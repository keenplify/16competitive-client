import { cachedStickerImage } from './sticker-image-cache'
import { matchMusicAssets, preloadMatchMusic } from './match-music-preload'
import { stickerImagePath } from '../../shared/stickers'
import { createHash, randomUUID } from 'node:crypto'
import { link, mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { getSessionToken } from '../auth'
import { prepareSkinStorage } from './shared-skin-storage'
import { createCatalogDownloadHold } from '../../shared/catalog-download-hold'
import {
  isBundledPingAssetPath,
  isFinishAssetPath,
  isTeammateTagAssetPath,
  versionedGameAssetHash
} from '../../shared/game-asset-path'

const MAP_BSP_PATH = /^maps\/[a-z0-9_]{1,64}\.bsp$/
const SHA256 = /^[a-f0-9]{64}$/
const MAX_ASSET_SIZE = 20 * 1024 * 1024
const MAX_MAP_SIZE = 128 * 1024 * 1024
// Some players connect over high-latency or lossy routes. Fetching the three
// GoldSrc models at once made one request prone to stalling behind the others.
// Keep the transfer small and give each model several bounded chances instead.
const DOWNLOAD_CONCURRENCY = 1
const ASSET_DOWNLOAD_RETRY_COUNT = 20
// The largest model is only a few hundred KB, but long-distance routes can
// take longer than 15 seconds to receive its complete response. Keep a bounded
// timeout without rejecting a usable slow connection.
const ASSET_DOWNLOAD_TIMEOUT_MS = 90_000
const ASSET_DOWNLOAD_RETRY_DELAY_MS = 1_000
const ASSET_DOWNLOAD_RETRY_MAX_DELAY_MS = 5_000
const MANIFEST_RETRY_COUNT = 60
const MANIFEST_RETRY_DELAY_MS = 1_000
const MANIFEST_RETRY_MAX_DELAY_MS = 5_000
const CATALOG_ASSET_PATH =
  /^(?:models|sound|sprites)\/16competitive\/[a-zA-Z0-9_/-]+\.(?:mdl|wav|spr)$/

interface MatchAsset {
  path: string
  sha256?: string
  mapResource?: true
}

interface MatchAssetsResponse {
  assets: MatchAsset[]
  musicAssets?: unknown
}

export interface MatchAssetPreloadProgress {
  status: 'checking' | 'downloading' | 'ready'
  completedFiles: number
  totalFiles: number
}

class NonRetryableAssetError extends Error {}

const preloads = new Map<string, Promise<void>>()
const preloadControllers = new Map<string, AbortController>()
const optionalMusicControllers = new Map<string, AbortController>()
const fastDlEligibleMatches = new Set<string>()
const mapPreloadMatches = new Set<string>()
const catalogHold = createCatalogDownloadHold()

/** Let the background catalog continue once this match no longer needs the connection. */
export const releaseCatalogDownloads = (matchId: string): void => catalogHold.release(matchId)

export const canUseMatchFastDlFallback = (matchId: string): boolean =>
  fastDlEligibleMatches.has(matchId)

export const isPreloadingMatchMap = (matchId: string): boolean => mapPreloadMatches.has(matchId)

const maxAssetSize = (path: string): number =>
  MAP_BSP_PATH.test(path) ? MAX_MAP_SIZE : MAX_ASSET_SIZE

const delay = (milliseconds: number): Promise<void> =>
  new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds))

const retryDelay = (baseDelay: number, maxDelay: number, attempt: number): number =>
  Math.min(baseDelay * attempt, maxDelay)

const isRetryableHttpStatus = (status: number): boolean =>
  status === 404 || status === 408 || status === 425 || status === 429 || status >= 500

const isMapResource = (path: string): boolean =>
  path.length <= 256 &&
  !path.includes('..') &&
  !path.includes('/16competitive/') &&
  path
    .split('/')
    .every(
      (part) =>
        /^[a-z0-9_-][a-z0-9_.-]*$/i.test(part) &&
        !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part) &&
        !part.endsWith('.')
    ) &&
  /^(?:maps\/.+\.(?:txt|res)|models\/.+\.mdl|sound\/.+\.(?:wav|mp3)|sprites\/.+\.(?:spr|txt)|gfx\/.+\.(?:tga|bmp)|overviews\/.+\.(?:txt|bmp|tga)|resource\/.+\.(?:txt|res|bmp|tga)|events\/.+\.sc|media\/.+\.(?:wav|mp3|png|jpg|webp|gif|mp4|webm)|[^/]+\.wad)$/.test(
    path
  )

const isValidGoldSrcAsset = (path: string, bytes: Buffer, mapResource = false): boolean => {
  if (
    bytes.length < (mapResource ? 1 : 16) ||
    bytes.length > (mapResource ? MAX_MAP_SIZE : maxAssetSize(path))
  )
    return false
  if (MAP_BSP_PATH.test(path)) return bytes.readInt32LE(0) === 30
  if (path.endsWith('.mdl')) return bytes.subarray(0, 4).toString() === 'IDST'
  if (path.endsWith('.spr')) return bytes.subarray(0, 4).toString() === 'IDSP'
  if (path.endsWith('.wav')) {
    return (
      bytes.subarray(0, 4).toString() === 'RIFF' &&
      bytes.length >= 12 &&
      bytes.subarray(8, 12).toString() === 'WAVE'
    )
  }
  if (mapResource && path.endsWith('.wad')) return /^WAD[23]$/.test(bytes.toString('ascii', 0, 4))
  if (mapResource && path.endsWith('.bmp')) return bytes.toString('ascii', 0, 2) === 'BM'
  return mapResource && isMapResource(path)
}

const isMatchAsset = (value: unknown): value is MatchAsset => {
  if (typeof value !== 'object' || value === null) return false
  const asset = value as Record<string, unknown>
  return (
    typeof asset.path === 'string' &&
    (asset.mapResource === undefined ||
      (asset.mapResource === true && isMapResource(asset.path))) &&
    (asset.sha256 === undefined || (typeof asset.sha256 === 'string' && SHA256.test(asset.sha256)))
  )
}

const isMatchAssetsResponse = (value: unknown): value is MatchAssetsResponse => {
  if (typeof value !== 'object' || value === null) return false
  const assets = (value as Record<string, unknown>).assets
  return Array.isArray(assets) && assets.every(isMatchAsset)
}

type AssetStorage = Awaited<ReturnType<typeof prepareSkinStorage>>

const destinationFor = async (storage: AssetStorage, asset: MatchAsset): Promise<string> => {
  const assetPath = asset.path
  if (
    !versionedGameAssetHash(assetPath) &&
    !MAP_BSP_PATH.test(assetPath) &&
    !isBundledPingAssetPath(assetPath) &&
    !isFinishAssetPath(assetPath) &&
    !isTeammateTagAssetPath(assetPath) &&
    !asset.mapResource
  )
    throw new Error(`Match manifest contains an unsafe asset path: ${assetPath}`)
  return storage.destination(assetPath)
}

const catalogDestinationFor = async (storage: AssetStorage, assetPath: string): Promise<string> => {
  if (!CATALOG_ASSET_PATH.test(assetPath) || assetPath.includes('..'))
    throw new Error(`Skin catalog contains an unsafe asset path: ${assetPath}`)
  return storage.destination(assetPath)
}

const expectedHashFor = (asset: MatchAsset): string => {
  if (
    asset.mapResource ||
    isBundledPingAssetPath(asset.path) ||
    isFinishAssetPath(asset.path) ||
    isTeammateTagAssetPath(asset.path)
  ) {
    if (!asset.sha256) throw new NonRetryableAssetError('Match asset manifest is invalid.')
    return asset.sha256
  }
  if (MAP_BSP_PATH.test(asset.path)) {
    if (!asset.sha256) throw new Error(`Match map is missing a SHA-256 hash: ${asset.path}`)
    return asset.sha256
  }
  const pathHash = versionedGameAssetHash(asset.path)
  if (!pathHash) throw new Error(`Match manifest contains an unsafe asset path: ${asset.path}`)
  if (asset.sha256 && !asset.sha256.startsWith(pathHash)) {
    throw new Error(`Match manifest hash does not match its asset path: ${asset.path}`)
  }
  return asset.sha256 ?? pathHash
}

const hasExpectedHash = async (
  destination: string,
  expectedHash: string,
  assetPath: string,
  mapResource = false
): Promise<boolean> => {
  const metadata = await stat(destination).catch(() => null)
  if (
    !metadata?.isFile() ||
    metadata.size < (mapResource ? 1 : 16) ||
    metadata.size > (mapResource ? MAX_MAP_SIZE : maxAssetSize(assetPath))
  ) {
    console.debug('[MatchAssets] cache miss', {
      destination,
      reason: metadata ? 'invalid-size-or-type' : 'missing'
    })
    return false
  }
  const bytes = await readFile(destination).catch(() => null)
  if (!bytes) {
    console.debug('[MatchAssets] cache read failed', { destination })
    return false
  }
  const actualHash = createHash('sha256').update(Buffer.from(bytes)).digest('hex')
  const valid = actualHash.startsWith(expectedHash)
  console.debug(`[MatchAssets] cache ${valid ? 'hit' : 'hash mismatch'}`, {
    destination,
    expectedHash,
    actualHash
  })
  return valid
}

const fetchAssetBytes = async (
  apiUrl: URL,
  matchId: string,
  asset: MatchAsset,
  token: string,
  expectedHash: string,
  signal: AbortSignal,
  onTransfer: (active: boolean) => void
): Promise<Buffer> => {
  const url = new URL(`/matches/${encodeURIComponent(matchId)}/assets/file`, apiUrl)
  url.searchParams.set('path', asset.path)

  for (let attempt = 1; attempt <= ASSET_DOWNLOAD_RETRY_COUNT; attempt += 1) {
    try {
      console.info('[MatchAssets] asset request started', {
        matchId,
        path: asset.path,
        attempt,
        maxAttempts: ASSET_DOWNLOAD_RETRY_COUNT
      })
      const response = await fetch(url, {
        headers: { authorization: `Bearer ${token}` },
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(ASSET_DOWNLOAD_TIMEOUT_MS)])
      })
      console.info('[MatchAssets] asset response received', {
        matchId,
        path: asset.path,
        attempt,
        status: response.status,
        contentType: response.headers.get('content-type'),
        contentLength: response.headers.get('content-length')
      })
      if (!response.ok) {
        const error = new Error(`Could not download ${asset.path} (${response.status}).`)
        if (!isRetryableHttpStatus(response.status)) {
          throw new NonRetryableAssetError(error.message)
        }
        throw error
      }
      if (!response.headers.get('content-type')?.startsWith('application/octet-stream')) {
        throw new NonRetryableAssetError(
          `Match asset server returned an invalid content type for ${asset.path}.`
        )
      }
      const lengthHeader = response.headers.get('content-length')
      const contentLength = lengthHeader === null ? NaN : Number(lengthHeader)
      if (
        Number.isFinite(contentLength) &&
        (contentLength < (asset.mapResource ? 1 : 16) ||
          contentLength > (asset.mapResource ? MAX_MAP_SIZE : maxAssetSize(asset.path)))
      ) {
        throw new NonRetryableAssetError(`Match asset has an unsupported size: ${asset.path}`)
      }

      onTransfer(true)
      const reader = response.body?.getReader()
      if (!reader) {
        onTransfer(false)
        throw new Error(`Match asset response was empty: ${asset.path}`)
      }
      const chunks: Uint8Array[] = []
      let size = 0
      const limit = asset.mapResource ? MAX_MAP_SIZE : maxAssetSize(asset.path)
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          size += value.byteLength
          if (size > limit) {
            await reader.cancel()
            throw new NonRetryableAssetError(`Match asset exceeds the size limit: ${asset.path}`)
          }
          chunks.push(value)
        }
      } finally {
        reader.releaseLock()
        onTransfer(false)
      }
      const bytes = Buffer.concat(chunks, size)
      console.info('[MatchAssets] asset body received', {
        matchId,
        path: asset.path,
        attempt,
        bytes: bytes.length
      })
      if (!isValidGoldSrcAsset(asset.path, bytes, asset.mapResource)) {
        throw new Error(`Match asset is not a valid GoldSrc asset: ${asset.path}`)
      }
      const actualHash = createHash('sha256').update(bytes).digest('hex')
      console.debug('[MatchAssets] asset validated', {
        matchId,
        path: asset.path,
        expectedHash,
        actualHash
      })
      if (!actualHash.startsWith(expectedHash)) {
        throw new Error(`Match asset integrity check failed: ${asset.path}`)
      }
      return bytes
    } catch (error) {
      console.warn('[MatchAssets] asset request failed', {
        matchId,
        path: asset.path,
        attempt,
        error: error instanceof Error ? error.message : String(error),
        aborted: signal.aborted
      })
      if (signal.aborted) {
        throw new NonRetryableAssetError('Match asset download was cancelled.')
      }
      if (error instanceof NonRetryableAssetError || attempt === ASSET_DOWNLOAD_RETRY_COUNT) {
        throw error
      }
      console.warn('[MatchAssets] asset download failed; retrying', {
        matchId,
        path: asset.path,
        attempt,
        maxAttempts: ASSET_DOWNLOAD_RETRY_COUNT,
        error: error instanceof Error ? error.message : String(error)
      })
      await delay(
        retryDelay(ASSET_DOWNLOAD_RETRY_DELAY_MS, ASSET_DOWNLOAD_RETRY_MAX_DELAY_MS, attempt)
      )
    }
  }

  throw new Error(`Could not download ${asset.path}.`)
}

const downloadAsset = async (
  apiUrl: URL,
  matchId: string,
  asset: MatchAsset,
  token: string,
  storage: AssetStorage,
  signal: AbortSignal,
  onTransfer: (active: boolean) => void
): Promise<void> => {
  const destination = await destinationFor(storage, asset)
  const expectedHash = expectedHashFor(asset)
  if (await hasExpectedHash(destination, expectedHash, asset.path, asset.mapResource)) {
    console.info('[MatchAssets] using cached asset', { matchId, path: asset.path })
    return
  }

  console.info('[MatchAssets] downloading asset', { matchId, path: asset.path, destination })
  const bytes = await fetchAssetBytes(
    apiUrl,
    matchId,
    asset,
    token,
    expectedHash,
    signal,
    onTransfer
  )
  await mkdir(dirname(destination), { recursive: true, mode: 0o700 })
  const temporary = `${destination}.${randomUUID()}.partial`
  try {
    await writeFile(temporary, bytes, { mode: 0o600 })
    if (asset.mapResource) {
      await link(temporary, destination).catch(async (error: NodeJS.ErrnoException) => {
        if (
          error.code !== 'EEXIST' ||
          !(await hasExpectedHash(destination, expectedHash, asset.path, true))
        )
          throw error
      })
    } else await rename(temporary, destination)
    console.info('[MatchAssets] asset installed', {
      matchId,
      path: asset.path,
      destination,
      bytes: bytes.length
    })
  } finally {
    await unlink(temporary).catch(() => undefined)
  }
}

export interface SkinAssetSyncProgress {
  status: 'syncing' | 'ready' | 'error'
  completedFiles: number
  totalFiles: number
  currentFile?: string
  message?: string
  downloaded?: boolean
}

interface CatalogAsset {
  path: string
  sha256: string
}

const isCatalogAsset = (value: unknown): value is CatalogAsset => {
  if (typeof value !== 'object' || value === null) return false
  const asset = value as Record<string, unknown>
  if (
    typeof asset.path !== 'string' ||
    !CATALOG_ASSET_PATH.test(asset.path) ||
    asset.path.includes('..') ||
    typeof asset.sha256 !== 'string' ||
    !SHA256.test(asset.sha256)
  ) {
    return false
  }
  const pathHash = versionedGameAssetHash(asset.path)
  return !pathHash || asset.sha256.startsWith(pathHash)
}

// Retry only transport/service failures. Validation and filesystem work stay outside
// this boundary so corrupt content and permission failures are reported immediately.
const fetchCatalogResource = async (
  url: URL,
  token: string,
  timeoutMs: number
): Promise<{ response: Response; bytes: Buffer }> => {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { authorization: `Bearer ${token}` },
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs)
      })
      if (!response.ok) {
        await response.body?.cancel()
        if (![408, 429, 500, 502, 503, 504].includes(response.status)) {
          throw new NonRetryableAssetError(`Asset service rejected request (${response.status}).`)
        }
        throw new Error(`Temporary asset service failure (${response.status}).`)
      }
      // Keep the timeout active until the entire response body arrives.
      const bytes = Buffer.from(await response.arrayBuffer())
      return { response, bytes }
    } catch (error) {
      if (error instanceof NonRetryableAssetError || attempt === 3) throw error
      console.warn('[MatchAssets] catalog request retry', {
        origin: url.origin,
        endpoint: url.pathname,
        attempt,
        maxAttempts: 3,
        delayMs: attempt * 1_000,
        error: error instanceof Error ? error.name : 'TransportError'
      })
      await delay(attempt * 1_000)
    }
  }
  throw new Error('Asset service retries exhausted.')
}

let skinSyncTask: {
  key: string
  task: Promise<void>
  listeners: Set<(progress: SkinAssetSyncProgress) => void>
  progress: SkinAssetSyncProgress | null
} | null = null

const syncSkinAssets = async (
  apiUrl: string,
  onProgress: (progress: SkinAssetSyncProgress) => void,
  storage: AssetStorage,
  token: string | null
): Promise<void> => {
  if (!token) {
    console.info('[MatchAssets] catalog sync blocked: no authenticated session')
    throw new NonRetryableAssetError('Sign in before downloading skin assets.')
  }
  console.info('[MatchAssets] catalog sync started', { apiUrl })
  const base = new URL(apiUrl)
  const { response, bytes: manifestBytes } = await fetchCatalogResource(
    new URL('/skins/assets/manifest', base),
    token,
    30_000
  )
  console.info('[MatchAssets] catalog response received', {
    status: response.status,
    contentType: response.headers.get('content-type')
  })
  if (!response.ok) throw new Error(`Could not load skin asset catalog (${response.status}).`)
  const payload: unknown = JSON.parse(manifestBytes.toString('utf8'))
  const assets =
    typeof payload === 'object' &&
    payload !== null &&
    Array.isArray((payload as { assets?: unknown }).assets)
      ? (payload as { assets: unknown[] }).assets
      : null
  if (!assets || !assets.every(isCatalogAsset)) {
    throw new Error('Skin asset catalog did not include valid SHA-256 hashes.')
  }
  const stickerAssets = (payload as { stickerAssets?: unknown }).stickerAssets ?? []
  if (!Array.isArray(stickerAssets) || stickerAssets.length > 10_000)
    throw new Error('Invalid sticker asset catalog')
  for (const asset of stickerAssets) {
    if (
      !isMatchAsset(asset) ||
      !asset.sha256 ||
      stickerImagePath(asset.path).split('/')[3] !== asset.sha256
    )
      throw new Error('Invalid sticker asset catalog')
  }
  // Older regional APIs may still return the full music catalog. Match music is on demand.
  const catalog = (assets as CatalogAsset[]).filter(
    (asset) => !asset.path.startsWith('sound/16competitive/music/')
  )
  const totalFiles = catalog.length + stickerAssets.length
  console.info('[MatchAssets] catalog loaded', {
    entries: catalog.length,
    assetRoot: storage.contentRoot
  })
  let completedFiles = 0
  console.info('[MatchAssets] catalog progress', {
    completedFiles,
    totalFiles
  })
  const activeDownloads = new Set<string>()
  let transferredFiles = false
  const publish = (): void =>
    onProgress({
      status: 'syncing',
      completedFiles,
      totalFiles,
      downloaded: transferredFiles || activeDownloads.size > 0,
      currentFile: activeDownloads.values().next().value
    })
  publish()
  await runWithConcurrency(
    catalog.map((asset) => async () => {
      console.info('[MatchAssets] catalog asset started', { path: asset.path })
      const destination = await catalogDestinationFor(storage, asset.path)
      if (!(await hasExpectedHash(destination, asset.sha256, asset.path))) {
        await catalogHold.whenFree()
        const fileUrl = new URL('/skins/assets/file', base)
        fileUrl.searchParams.set('path', asset.path)
        activeDownloads.add(asset.path)
        publish()
        let downloaded: Awaited<ReturnType<typeof fetchCatalogResource>>
        try {
          downloaded = await fetchCatalogResource(fileUrl, token, 90_000)
        } finally {
          activeDownloads.delete(asset.path)
          publish()
        }
        const { response: result, bytes } = downloaded
        console.info('[MatchAssets] catalog asset response received', {
          path: asset.path,
          status: result.status,
          contentType: result.headers.get('content-type'),
          contentLength: result.headers.get('content-length')
        })
        if (!result.ok) throw new Error(`Could not download ${asset.path} (${result.status}).`)
        if (!result.headers.get('content-type')?.startsWith('application/octet-stream')) {
          throw new Error(`Skin asset server returned an invalid content type: ${asset.path}`)
        }
        console.info('[MatchAssets] catalog asset body received', {
          path: asset.path,
          bytes: bytes.length
        })
        if (!isValidGoldSrcAsset(asset.path, bytes))
          throw new Error(`Skin asset is not a valid GoldSrc asset: ${asset.path}`)
        const actualHash = createHash('sha256').update(bytes).digest('hex')
        if (actualHash !== asset.sha256) {
          throw new Error(`Skin asset integrity check failed: ${asset.path}`)
        }
        await mkdir(dirname(destination), { recursive: true, mode: 0o700 })
        const temporary = `${destination}.${randomUUID()}.partial`
        try {
          await writeFile(temporary, bytes, { mode: 0o600 })
          if (!(await hasExpectedHash(temporary, asset.sha256, asset.path))) {
            throw new Error(`Skin asset failed on-disk hash validation: ${asset.path}`)
          }
          await rename(temporary, destination)
          transferredFiles = true
          console.info('[MatchAssets] catalog asset installed', {
            path: asset.path,
            destination,
            bytes: bytes.length
          })
        } finally {
          await unlink(temporary).catch(() => undefined)
        }
      }
      completedFiles += 1
      console.info('[MatchAssets] catalog progress', {
        completedFiles,
        totalFiles,
        path: asset.path
      })
      publish()
    })
  )
  for (const asset of stickerAssets as CatalogAsset[]) {
    await catalogHold.whenFree()
    await cachedStickerImage(asset.path, apiUrl, (active) => {
      if (active) {
        transferredFiles = true
        activeDownloads.add(asset.path)
      } else {
        activeDownloads.delete(asset.path)
      }
      publish()
    })
    completedFiles += 1
    publish()
  }
  onProgress({
    status: 'ready',
    completedFiles: totalFiles,
    totalFiles,
    downloaded: transferredFiles
  })
  console.info('[MatchAssets] catalog sync ready', { count: totalFiles })
}

export const startSkinAssetSync = async (
  apiUrl: string,
  onProgress: (progress: SkinAssetSyncProgress) => void,
  game: 'cs16' | 'cs13' = 'cs16'
): Promise<void> => {
  try {
    const storage = await prepareSkinStorage(game)
    const token = getSessionToken()
    const key = JSON.stringify([storage.contentRoot, apiUrl, token])
    while (skinSyncTask && skinSyncTask.key !== key) {
      await skinSyncTask.task.catch(() => undefined)
    }
    if (!skinSyncTask) {
      const entry = {
        key,
        task: Promise.resolve(),
        listeners: new Set<(progress: SkinAssetSyncProgress) => void>(),
        progress: null as SkinAssetSyncProgress | null
      }
      skinSyncTask = entry
      // Start on the next microtask so the first subscriber sees every update.
      entry.task = Promise.resolve()
        .then(() =>
          syncSkinAssets(
            apiUrl,
            (progress) => {
              entry.progress = progress
              for (const listener of entry.listeners) listener(progress)
            },
            storage,
            token
          )
        )
        .finally(() => {
          if (skinSyncTask === entry) skinSyncTask = null
        })
    }
    const entry = skinSyncTask
    entry.listeners.add(onProgress)
    if (entry.progress) onProgress(entry.progress)
    try {
      await entry.task
    } finally {
      entry.listeners.delete(onProgress)
    }
  } catch (error) {
    console.error('[MatchAssets] catalog sync failed', {
      error: error instanceof Error ? error.message : String(error)
    })
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : ''
    const message =
      code === 'EACCES' || code === 'EPERM' || code === 'EROFS'
        ? 'Counter-Strike folder is not writable. Check its permissions in Settings.'
        : error instanceof Error && error.message.includes('Choose your Counter-Strike folder')
          ? 'Choose your Counter-Strike folder in Settings to download skin assets.'
          : 'Could not download skin assets. Check your connection and try again.'
    onProgress({ status: 'error', completedFiles: 0, totalFiles: 0, message })
    throw error
  }
}

const runWithConcurrency = async (tasks: Array<() => Promise<void>>): Promise<void> => {
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      const task = tasks[next++]
      await task()
    }
  }
  await Promise.all(Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, tasks.length) }, worker))
}

const loadManifest = async (
  manifestUrl: URL,
  token: string,
  signal: AbortSignal,
  localMusic = false
): Promise<MatchAssetsResponse> => {
  console.info('[MatchAssets] manifest request started', {
    url: manifestUrl.toString(),
    maxAttempts: MANIFEST_RETRY_COUNT
  })
  for (let attempt = 1; attempt <= MANIFEST_RETRY_COUNT; attempt += 1) {
    try {
      const response = await fetch(manifestUrl, {
        headers: {
          authorization: `Bearer ${token}`,
          'X-16C-Ping-Sprites': 'v3',
          'X-16C-Finish-Assets': 'v1',
          ...(localMusic ? { 'X-16C-Local-Music': 'v1' } : { 'X-16C-Map-Resources': 'v1' })
        },
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)])
      })
      if (response.ok) {
        const payload: unknown = await response.json().catch(() => null)
        if (!isMatchAssetsResponse(payload)) {
          throw new NonRetryableAssetError('Match asset manifest is invalid.')
        }
        console.info('[MatchAssets] manifest loaded', {
          status: response.status,
          assetCount: payload.assets.length,
          attempt
        })
        return payload
      }

      // A match can be assigned just before its asset authorization record is
      // visible on the regional API. Network outages, rate limits and temporary
      // server failures should also keep retrying while the match remains active.
      if (!isRetryableHttpStatus(response.status)) {
        throw new NonRetryableAssetError(
          `Could not load required match assets (${response.status}).`
        )
      }
      if (attempt === MANIFEST_RETRY_COUNT) {
        throw new Error(`Could not load required match assets (${response.status}).`)
      }
    } catch (error) {
      if (signal.aborted) {
        throw new NonRetryableAssetError('Match asset download was cancelled.')
      }
      if (error instanceof NonRetryableAssetError || attempt === MANIFEST_RETRY_COUNT) {
        throw error
      }
      console.warn('[MatchAssets] manifest request failed; retrying', {
        url: manifestUrl.toString(),
        attempt,
        maxAttempts: MANIFEST_RETRY_COUNT,
        error: error instanceof Error ? error.message : String(error)
      })
    }

    await delay(retryDelay(MANIFEST_RETRY_DELAY_MS, MANIFEST_RETRY_MAX_DELAY_MS, attempt))
  }
  throw new Error('Could not load required match assets.')
}

const preload = async (
  matchId: string,
  hostApiUrl: string,
  onProgress: ((progress: MatchAssetPreloadProgress) => void) | undefined,
  signal: AbortSignal,
  game: 'cs16' | 'cs13',
  token = getSessionToken()
): Promise<void> => {
  if (!/^[a-z0-9-]{36}$/i.test(matchId)) throw new Error('Invalid match ID for asset download.')
  if (!token) throw new Error('Sign in again before downloading match assets.')
  const apiUrl = new URL(hostApiUrl)
  if (!['https:', 'http:'].includes(apiUrl.protocol) || apiUrl.username || apiUrl.password) {
    throw new Error('Match asset server URL is invalid.')
  }
  const storage = await prepareSkinStorage(game, true)
  const manifestUrl = new URL(`/matches/${encodeURIComponent(matchId)}/assets`, apiUrl)
  console.info('[MatchAssets] match preload started', { matchId, assetRoot: storage.contentRoot })
  onProgress?.({ status: 'checking', completedFiles: 0, totalFiles: 0 })
  const payload = await loadManifest(manifestUrl, token, signal, game === 'cs16')
  let music: ReturnType<typeof matchMusicAssets> = []
  if (game === 'cs16') {
    try {
      music = matchMusicAssets(payload.musicAssets)
    } catch {
      console.warn('[MatchAssets] optional music manifest invalid', { matchId })
    }
  }
  // Match Found starts this preload; overlap the recipe request with model work.
  const uniqueAssets = new Map<string, MatchAsset>()
  for (const asset of payload.assets) {
    if (asset.mapResource && game !== 'cs13')
      throw new NonRetryableAssetError('Unexpected map resource.')
    await destinationFor(storage, asset)
    expectedHashFor(asset)
    if (uniqueAssets.has(asset.path))
      throw new Error(`Match manifest has a duplicate asset: ${asset.path}`)
    uniqueAssets.set(asset.path, asset)
  }
  const pendingMaps = new Set([...uniqueAssets.keys()].filter((path) => MAP_BSP_PATH.test(path)))
  if (pendingMaps.size) mapPreloadMatches.add(matchId)
  // GoldSrc only requests missing resources. Remove any invalid launcher-managed
  // copy before allowing an in-game download fallback.
  for (const asset of uniqueAssets.values()) {
    const destination = await destinationFor(storage, asset)
    if (
      (await stat(destination).catch(() => null)) &&
      !(await hasExpectedHash(destination, expectedHashFor(asset), asset.path, asset.mapResource))
    ) {
      if (asset.mapResource)
        throw new Error(`Existing map resource differs from the match version: ${asset.path}`)
      await unlink(destination)
      console.warn('[MatchAssets] removed invalid managed asset before FastDL fallback', {
        matchId,
        path: asset.path
      })
    }
  }
  if (game === 'cs16') fastDlEligibleMatches.add(matchId)
  console.info('[MatchAssets] preparing match assets', { matchId, count: uniqueAssets.size })
  let completedFiles = 0
  const totalFiles = uniqueAssets.size
  let activeTransfers = 0
  const reportProgress = (): void => {
    if (!signal.aborted)
      onProgress?.({
        status: activeTransfers > 0 ? 'downloading' : 'checking',
        completedFiles,
        totalFiles
      })
  }
  const onTransfer = (active: boolean): void => {
    activeTransfers += active ? 1 : -1
    reportProgress()
  }
  // Optional MP3s start at Match Found but must not delay required readiness.
  if (music.length) {
    const musicController = new AbortController()
    optionalMusicControllers.set(matchId, musicController)
    const musicSignal = AbortSignal.any([signal, musicController.signal])
    let completedMusicFiles = 0
    console.info('[MatchAssets] optional music download started', {
      matchId,
      totalFiles: music.length
    })
    void runWithConcurrency(
      music.map((asset) => async () => {
        musicSignal.throwIfAborted()
        await preloadMatchMusic(asset, storage.destination, apiUrl, matchId, token, musicSignal)
        if (!musicSignal.aborted) {
          completedMusicFiles += 1
          console.info('[MatchAssets] optional music progress', {
            matchId,
            completedFiles: completedMusicFiles,
            totalFiles: music.length
          })
        }
      })
    )
      .then(
        () => {
          if (!musicSignal.aborted)
            console.info('[MatchAssets] optional music cached', {
              matchId,
              totalFiles: music.length
            })
        },
        (error: unknown) => {
          if (!musicSignal.aborted)
            console.warn('[MatchAssets] optional music download unavailable', {
              matchId,
              code:
                error instanceof Error && /^MUSIC_[A-Z_]{1,64}$/.test(error.message)
                  ? error.message
                  : 'MUSIC_DOWNLOAD_FAILED'
            })
        }
      )
      .finally(() => {
        if (optionalMusicControllers.get(matchId) === musicController)
          optionalMusicControllers.delete(matchId)
      })
  }
  console.info('[MatchAssets] match download progress', {
    matchId,
    completedFiles,
    totalFiles
  })
  reportProgress()
  await runWithConcurrency(
    [...uniqueAssets.values()].map((asset) => async () => {
      await downloadAsset(apiUrl, matchId, asset, token, storage, signal, onTransfer)
      // Only the map must come from the launcher. Once it is verified, the game can
      // download the remaining files itself, so launch and copy stop waiting for them.
      if (pendingMaps.delete(asset.path) && !pendingMaps.size) mapPreloadMatches.delete(matchId)
      completedFiles += 1
      console.info('[MatchAssets] match asset progress', {
        matchId,
        path: asset.path,
        completedFiles,
        totalFiles
      })
      reportProgress()
    })
  )
  console.info('[MatchAssets] match assets ready', { matchId, count: uniqueAssets.size })
  onProgress?.({ status: 'ready', completedFiles: totalFiles, totalFiles })
}

export const startMatchAssetPreload = (
  matchId: string,
  hostApiUrl: string,
  onProgress?: (progress: MatchAssetPreloadProgress) => void,
  game: 'cs16' | 'cs13' = 'cs16',
  sessionToken?: string
): Promise<void> => {
  const current = preloads.get(matchId)
  if (current) return current
  fastDlEligibleMatches.delete(matchId)
  mapPreloadMatches.delete(matchId)
  // Only this match's missing files download until the match ends.
  catalogHold.hold(matchId)
  const controller = new AbortController()
  const task = preload(matchId, hostApiUrl, onProgress, controller.signal, game, sessionToken)
  preloads.set(matchId, task)
  preloadControllers.set(matchId, controller)
  void task.then(
    () => {
      console.info('[MatchAssets] match preload finished', { matchId })
      if (preloadControllers.get(matchId) === controller) {
        preloadControllers.delete(matchId)
      }
    },
    (error: unknown) => {
      controller.abort()
      console.error('[MatchAssets] match preload failed', {
        matchId,
        error: error instanceof Error ? error.message : String(error)
      })
      // Do not leave a rejected preload cached. After connectivity returns the
      // recovered match_connect event must be able to start a fresh preload.
      if (preloads.get(matchId) === task) preloads.delete(matchId)
      if (preloadControllers.get(matchId) === controller) {
        preloadControllers.delete(matchId)
      }
    }
  )
  return task
}

export const waitForMatchAssetPreload = async (matchId: string): Promise<void> => {
  const task = preloads.get(matchId)
  if (!task) throw new Error('Required match asset preload did not start.')
  await task
}

export const clearMatchAssetPreload = (matchId: string, matchEnded = true): void => {
  console.info('[MatchAssets] match preload cancelled', { matchId })
  if (matchEnded) catalogHold.release(matchId)
  fastDlEligibleMatches.delete(matchId)
  mapPreloadMatches.delete(matchId)
  preloadControllers.get(matchId)?.abort()
  preloadControllers.delete(matchId)
  optionalMusicControllers.get(matchId)?.abort()
  optionalMusicControllers.delete(matchId)
  preloads.delete(matchId)
}
