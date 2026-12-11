import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { chmod, link, lstat, mkdir, open, unlink, type FileHandle } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createGunzip, createZstdDecompress } from 'node:zlib'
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
function safeArchiveName(name: string): boolean {
  const parts = name.split('/')
  return !(
    name.length > 1024 ||
    parts.some(
      (part) =>
        !part ||
        part === '.' ||
        part === '..' ||
        part.endsWith(' ') ||
        part.endsWith('.') ||
        // eslint-disable-next-line no-control-regex -- archive names must exclude Windows control characters.
        /[<>:"\\|?*\x00-\x1f]/.test(part) ||
        /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[0-9¹²³])(?:\.|$)/i.test(part) ||
        /^(?:config\.cfg|\.16competitive-nextclient-v1)$/i.test(part)
    )
  )
}

function archivePath(entry: Entry): string {
  const name = entry.fileName.replace(/\/$/, '')
  const type = (entry.externalFileAttributes >>> 16) & 0xf000
  const directory = entry.fileName.endsWith('/')
  if (
    !safeArchiveName(name) ||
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
  validateEntry?: (path: string) => void,
  /** False when the unpacked size is not pinned: totalBytes is then only an upper bound. */
  exactSize = true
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
    if (exactSize && size !== totalBytes) throw new Error('Incomplete game archive.')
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

const tarText = (header: Buffer, start: number, length: number): string => {
  const field = header.subarray(start, start + length)
  const end = field.indexOf(0)
  return field.subarray(0, end < 0 ? length : end).toString('utf8')
}

export interface GameTarOptions {
  compression: 'zstd' | 'gzip'
  /** False when the unpacked size is not pinned: totalBytes is then only an upper bound. */
  exactSize: boolean
  /** Keep the owner-executable bit, for archives that carry Linux programs and scripts. */
  keepExecutable: boolean
}

/**
 * Unpack a compressed ustar archive of plain files and directories. Entries are checked as they
 * arrive, so the caller must discard root on any failure.
 */
export async function extractGameTar(
  path: string,
  root: string,
  totalBytes: number,
  signal: AbortSignal,
  options: GameTarOptions
): Promise<void> {
  const source = createReadStream(path, { signal })
  const unpacked = options.compression === 'gzip' ? createGunzip() : createZstdDecompress()
  source.on('error', (error) => unpacked.destroy(error))
  source.pipe(unpacked)
  const seen = new Set<string>()
  let pending: Buffer = Buffer.alloc(0)
  let file: FileHandle | null = null
  let remaining = 0
  let padding = 0
  let size = 0
  let ended = false
  try {
    for await (const chunk of unpacked as AsyncIterable<Buffer>) {
      signal.throwIfAborted()
      const data = pending.length ? Buffer.concat([pending, chunk]) : chunk
      let offset = 0
      while (offset < data.length) {
        if (remaining > 0) {
          const part = data.subarray(offset, offset + Math.min(remaining, data.length - offset))
          let written = 0
          while (written < part.length)
            written += (await file!.write(part, written, part.length - written)).bytesWritten
          remaining -= part.length
          offset += part.length
          if (!remaining) {
            await file!.close()
            file = null
          }
          continue
        }
        if (padding > 0) {
          const skipped = Math.min(padding, data.length - offset)
          padding -= skipped
          offset += skipped
          continue
        }
        if (data.length - offset < 512) break
        const header = data.subarray(offset, offset + 512)
        offset += 512
        if (header.every((byte) => byte === 0)) {
          ended = true
          continue
        }
        let sum = 0
        for (let index = 0; index < 512; index += 1)
          sum += index >= 148 && index < 156 ? 32 : header[index]
        const type = String.fromCharCode(header[156])
        const prefix = tarText(header, 345, 155)
        // GNU tar writes "./name" and a "./" entry for the archive root.
        const name = ((prefix ? prefix + '/' : '') + tarText(header, 0, 100))
          .replace(/^(?:\.\/)+/, '')
          .replace(/\/$/, '')
        const directory = type === '5'
        const length = Number.parseInt(tarText(header, 124, 12), 8)
        if (
          ended ||
          // POSIX writes "ustar\0", GNU tar "ustar ".
          tarText(header, 257, 5) !== 'ustar' ||
          Number.parseInt(tarText(header, 148, 8), 8) !== sum ||
          !['0', '\0', '5'].includes(type) ||
          !/^[0-7]{11}$/.test(tarText(header, 124, 12)) ||
          (directory && length !== 0) ||
          (name === '' ? !directory : !safeArchiveName(name) || seen.has(name.toLowerCase()))
        )
          throw new Error('Unsafe game archive entry.')
        if (directory) {
          if (name) await mkdir(join(root, name), { recursive: true })
          continue
        }
        seen.add(name.toLowerCase())
        size += length
        if (size > totalBytes || seen.size > 120_000)
          throw new Error('Invalid game archive contents.')
        const target = join(root, name)
        await mkdir(dirname(target), { recursive: true })
        file = await open(target, 'wx')
        if (options.keepExecutable && Number.parseInt(tarText(header, 100, 8), 8) & 0o100)
          await chmod(target, 0o755)
        remaining = length
        padding = (512 - (length % 512)) % 512
        if (!remaining) {
          await file.close()
          file = null
        }
      }
      pending = Buffer.from(data.subarray(offset))
    }
    if (
      !ended ||
      remaining ||
      pending.some((byte) => byte !== 0) ||
      (options.exactSize && size !== totalBytes)
    )
      throw new Error('Incomplete game archive.')
  } finally {
    await file?.close().catch(() => undefined)
    source.destroy()
    unpacked.destroy()
  }
}

/** The base game archive is a zip or, for a smaller download, a .tar.zst. */
export const extractGameBase = (
  path: string,
  root: string,
  distribution: GameArchiveDistribution,
  signal: AbortSignal
): Promise<void> =>
  new URL(distribution.url).pathname.endsWith('.tar.zst')
    ? extractGameTar(path, root, distribution.unpackedBytes, signal, {
        compression: 'zstd',
        exactSize: true,
        keepExecutable: false
      })
    : extractGameArchive(path, root, distribution.unpackedBytes, signal)
