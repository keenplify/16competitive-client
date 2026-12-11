import { createHash } from 'node:crypto'
import { open } from 'node:fs/promises'

/** The managed NextClient is this fork; its GitHub releases are the update channel. */
export const forkRepository = 'keenplify/pNextClient'
const maxArchiveBytes = 256 * 1024 * 1024
const hex64 = /^[a-f0-9]{64}$/
const tagPattern = /^v?\d+\.\d+\.\d+(?:[-.][0-9A-Za-z]+)*$/

export interface ForkArchive {
  archiveUrl: string
  archiveSha256: string
  archiveSizeBytes: number
}

export interface ForkRelease extends ForkArchive {
  tag: string
  commit: string
  /** The native Linux build of the same release, when GitHub lists it with a digest. */
  linux: ForkArchive | null
  /** The stock client_mini.dll of this release, before any bridge replaces it. */
  clientMiniSha256: string
}

export interface ForkReleaseSource {
  latest(signal: AbortSignal): Promise<ForkRelease | null>
  download(
    release: ForkArchive,
    path: string,
    progress: (downloadedBytes: number) => void,
    signal: AbortSignal
  ): Promise<void>
}

const assetPrefix = `https://github.com/${forkRepository}/releases/download/`

async function boundedJson(url: string, limit: number, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    credentials: 'omit',
    // GitHub rejects requests without a user agent; keep it generic.
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'game-launcher' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)])
  })
  if (response.status === 404) {
    await response.body?.cancel()
    return null
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error('NextClient release lookup failed.')
  }
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.byteLength
    if (size > limit) throw new Error('Oversized NextClient release description.')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

/** Validate a release description against the release GitHub lists it under. */
export function parseForkRelease(
  listing: unknown,
  description: (assetUrl: string) => Promise<unknown>
): Promise<ForkRelease | null> {
  return (async () => {
    const release = listing as {
      tag_name?: unknown
      draft?: unknown
      prerelease?: unknown
      assets?: unknown
    } | null
    if (!release || typeof release.tag_name !== 'string' || !tagPattern.test(release.tag_name))
      return null
    if (release.draft || release.prerelease || !Array.isArray(release.assets)) return null
    const tag = release.tag_name
    const asset = (name: string): { url: string; size: number; digest: string | null } | null => {
      const found = (release.assets as { name?: unknown }[]).find((item) => item?.name === name) as
        { browser_download_url?: unknown; size?: unknown; digest?: unknown } | undefined
      const url = found?.browser_download_url
      if (
        typeof url !== 'string' ||
        url !== `${assetPrefix}${encodeURIComponent(tag)}/${encodeURIComponent(name)}` ||
        !Number.isSafeInteger(found?.size)
      )
        return null
      // GitHub computes this SHA-256 itself when the asset is uploaded.
      const digest =
        typeof found!.digest === 'string' ? /^sha256:([a-f0-9]{64})$/.exec(found!.digest) : null
      return { url, size: found!.size as number, digest: digest?.[1] ?? null }
    }
    const archive = asset(`NextClient-${tag}.zip`)
    const manifest = asset(`NextClient-${tag}.release.json`)
    const linux = asset(`NextClient-${tag}-linux.tar.gz`)
    // A release still being built has no assets yet: nothing to install.
    if (!archive || !manifest || manifest.size > 4096) return null
    const value = (await description(manifest.url)) as Record<string, unknown> | null
    if (
      !value ||
      value.schemaVersion !== 1 ||
      value.repository !== forkRepository ||
      value.tag !== tag ||
      value.archiveName !== `NextClient-${tag}.zip` ||
      typeof value.commit !== 'string' ||
      !/^[a-f0-9]{40}$/.test(value.commit) ||
      typeof value.archiveSha256 !== 'string' ||
      !hex64.test(value.archiveSha256) ||
      typeof value.clientMiniSha256 !== 'string' ||
      !hex64.test(value.clientMiniSha256) ||
      value.archiveSizeBytes !== archive.size ||
      (archive.digest !== null && archive.digest !== value.archiveSha256) ||
      archive.size < 1 ||
      archive.size > maxArchiveBytes
    )
      throw new Error('Invalid NextClient release description.')
    return {
      tag,
      commit: value.commit,
      archiveUrl: archive.url,
      archiveSha256: value.archiveSha256,
      archiveSizeBytes: archive.size,
      clientMiniSha256: value.clientMiniSha256,
      linux:
        linux?.digest && linux.size > 0 && linux.size <= maxArchiveBytes
          ? { archiveUrl: linux.url, archiveSha256: linux.digest, archiveSizeBytes: linux.size }
          : null
    }
  })()
}

export const githubForkReleases: ForkReleaseSource = {
  async latest(signal) {
    const listing = await boundedJson(
      `https://api.github.com/repos/${forkRepository}/releases/latest`,
      1024 * 1024,
      signal
    )
    return parseForkRelease(listing, (url) => boundedJson(url, 4096, signal))
  },

  /** GitHub redirects release assets to its storage host, so redirects are followed here. */
  async download(release, path, progress, signal) {
    const stalled = new AbortController()
    const interrupt = (): void => stalled.abort(new Error('NextClient download stalled.'))
    let idle = setTimeout(interrupt, 15_000)
    const file = await open(path, 'wx', 0o600)
    try {
      const response = await fetch(release.archiveUrl, {
        credentials: 'omit',
        headers: { 'User-Agent': 'game-launcher' },
        signal: AbortSignal.any([signal, stalled.signal])
      })
      if (!response.ok || !response.body) {
        await response.body?.cancel()
        throw new Error('NextClient download failed.')
      }
      const hash = createHash('sha256')
      let size = 0
      for await (const chunk of response.body) {
        clearTimeout(idle)
        idle = setTimeout(interrupt, 15_000)
        size += chunk.byteLength
        if (size > release.archiveSizeBytes) throw new Error('Oversized NextClient download.')
        let written = 0
        while (written < chunk.byteLength)
          written += (await file.write(chunk, written, chunk.byteLength - written)).bytesWritten
        hash.update(chunk)
        progress(size)
      }
      signal.throwIfAborted()
      if (size !== release.archiveSizeBytes || hash.digest('hex') !== release.archiveSha256)
        throw new Error('NextClient download verification failed.')
    } finally {
      clearTimeout(idle)
      await file.close()
    }
  }
}
