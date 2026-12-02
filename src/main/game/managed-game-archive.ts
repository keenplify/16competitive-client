import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { link, lstat, mkdir, open, unlink, type FileHandle } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import yauzl, { type Entry } from 'yauzl'
import type { NextClientInstallProgress } from '../../shared/game-settings'
import { availableArchiveMirrors, readGameArchiveMirror } from '../../shared/game-archive-mirrors'

export interface GameArchiveDistribution {
  url: string
  sha256: string
  sizeBytes: number
  unpackedBytes: number
}
type Progress = (progress: NextClientInstallProgress) => void

export function validateGameDistribution(distribution: GameArchiveDistribution): void {
  const url = new URL(distribution.url)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hash ||
    !/^[a-f0-9]{64}$/.test(distribution.sha256) ||
    !Number.isSafeInteger(distribution.sizeBytes) ||
    distribution.sizeBytes <= 0 ||
    distribution.sizeBytes > 4 * 1024 ** 3 ||
    !Number.isSafeInteger(distribution.unpackedBytes) ||
    distribution.unpackedBytes <= 0 ||
    distribution.unpackedBytes > 16 * 1024 ** 3
  )
    throw new Error('Invalid game distribution.')
}

async function downloadFromMirror(
  file: FileHandle,
  url: string,
  distribution: GameArchiveDistribution,
  progress: Progress,
  signal: AbortSignal
): Promise<void> {
  const hash = createHash('sha256')
  let lastUpdate = 0
  await readGameArchiveMirror(url, distribution.sizeBytes, signal, async (chunk, offset) => {
    let written = 0
    while (written < chunk.byteLength) {
      const { bytesWritten } = await file.write(
        chunk,
        written,
        chunk.byteLength - written,
        offset + written
      )
      written += bytesWritten
    }
    hash.update(chunk)
    if (Date.now() - lastUpdate >= 150) {
      progress({
        phase: 'downloading',
        downloadedBytes: offset + written,
        totalBytes: distribution.sizeBytes
      })
      lastUpdate = Date.now()
    }
  })
  if (hash.digest('hex') !== distribution.sha256)
    throw new Error('Game archive verification failed.')
}

/** Each attempt owns a fresh file in the caller's private staging directory. */
export async function downloadGameArchive(
  path: string,
  distribution: GameArchiveDistribution,
  progress: Progress,
  signal: AbortSignal,
  resolvePreferredOrigin?: () => Promise<string>
): Promise<void> {
  validateGameDistribution(distribution)
  signal.throwIfAborted()
  const urls = resolvePreferredOrigin
    ? await availableArchiveMirrors(
        new URL(distribution.url),
        distribution.sizeBytes,
        resolvePreferredOrigin,
        signal
      )
    : [distribution.url]
  let lastError: unknown = new Error('No regional server has this game archive available.')
  const file = await open(path, 'wx', 0o600)
  let complete = false
  try {
    for (const url of urls) {
      signal.throwIfAborted()
      try {
        await downloadFromMirror(file, url, distribution, progress, signal)
        complete = true
        return
      } catch (error) {
        signal.throwIfAborted()
        if (
          ['ENOSPC', 'EIO', 'EACCES', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')
        )
          throw error
        await file.truncate(0)
        lastError = error
      }
    }
    throw lastError
  } finally {
    await file.close()
    if (!complete) await unlink(path)
  }
}

/** Retain the complete download across an interrupted extraction or a cancelled game-base picker. */
export async function cachedGameArchive(
  root: string,
  stage: string,
  distribution: GameArchiveDistribution,
  progress: Progress,
  signal: AbortSignal,
  resolvePreferredOrigin?: () => Promise<string>
): Promise<string> {
  validateGameDistribution(distribution)
  const cache = join(root, distribution.sha256 + '.zip')
  const verified = async (): Promise<boolean> => {
    const meta = await lstat(cache).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error
      return null
    })
    if (!meta?.isFile() || meta.size !== distribution.sizeBytes) return false
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(cache, { signal })) hash.update(chunk)
    return hash.digest('hex') === distribution.sha256
  }
  if (await verified()) return cache
  const privateZip = join(stage, 'download.zip')
  await downloadGameArchive(privateZip, distribution, progress, signal, resolvePreferredOrigin)
  try {
    await link(privateZip, cache)
    return cache
  } catch {
    // Keep unknown cache contents intact. Concurrent winners may provide the same verified ZIP.
    return (await verified()) ? cache : privateZip
  }
}

/** Check Windows names even when validating an archive on a different platform. */
function archivePath(entry: Entry): string {
  const name = entry.fileName.replace(/\/$/, '')
  const parts = name.split('/')
  const type = (entry.externalFileAttributes >>> 16) & 0xf000
  const directory = entry.fileName.endsWith('/')
  if (
    name.length > 1024 ||
    parts.some(
      (part) =>
        !part ||
        part === '.' ||
        part === '..' ||
        part.endsWith(' ') ||
        part.endsWith('.') ||
        // eslint-disable-next-line no-control-regex -- ZIP names must exclude Windows control characters.
        /[<>:"\\|?*\x00-\x1f]/.test(part) ||
        /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³])(?:\.|$)/i.test(part) ||
        /^(?:config\.cfg|\.16competitive-nextclient-v1)$/i.test(part)
    ) ||
    (type !== 0 && type !== (directory ? 0x4000 : 0x8000)) ||
    (entry.externalFileAttributes & 0x400) !== 0 ||
    entry.isEncrypted() ||
    ![0, 8].includes(entry.compressionMethod) ||
    (directory && entry.uncompressedSize !== 0)
  )
    throw new Error('Unsafe game archive entry.')
  return name
}

export async function extractGameArchive(
  path: string,
  root: string,
  totalBytes: number,
  signal: AbortSignal,
  validateEntry?: (path: string) => void
): Promise<void> {
  const zip = await yauzl.openPromise(path, { strictFileNames: true, autoClose: false })
  try {
    if (!zip.entryCount || zip.entryCount > 120_000)
      throw new Error('Unexpected game archive entry count.')
    const entries: Entry[] = []
    const seen = new Set<string>()
    let size = 0
    for await (const entry of zip.eachEntry()) {
      signal.throwIfAborted()
      const path = archivePath(entry)
      validateEntry?.(entry.fileName)
      const name = path.toLowerCase()
      size += entry.uncompressedSize
      if (!Number.isSafeInteger(size) || size > totalBytes || seen.has(name))
        throw new Error('Invalid game archive contents.')
      seen.add(name)
      entries.push(entry)
    }
    if (size !== totalBytes) throw new Error('Incomplete game archive.')
    for (const entry of entries) {
      signal.throwIfAborted()
      const target = join(root, entry.fileName)
      if (entry.fileName.endsWith('/')) {
        await mkdir(target, { recursive: true })
        continue
      }
      await mkdir(dirname(target), { recursive: true })
      const input = await zip.openReadStreamPromise(entry)
      await pipeline(input, createWriteStream(target, { flags: 'wx' }), { signal })
    }
  } finally {
    zip.close()
  }
}
