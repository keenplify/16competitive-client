import { readdir, realpath, stat, readFile } from 'node:fs/promises'
import { dirname, join, relative, isAbsolute } from 'node:path'
import { getSessionPlayerId, getSessionToken } from './auth'
import { legacyGameFolders } from './game/cs13-demo'
import {
  readSavedReplay,
  replayStorageStatus,
  saveReplay,
  savedReplayIds,
  setReplayStorage
} from './replay-store'
import { API_BASE_URL } from './config'
import { savedGames } from './live-watch'
import type { RecentGame } from '../shared/live-watch'
import { getGameSettings, getSavedCs16Executable } from './game/game-settings'
import { macGameDataRoot } from './game/mac-xash'
import { usesWindowsXash, windowsXashRoot } from './game/windows-xash'
import { getMatchmakingNodes, resolvePreferredMatchmakingApiUrl } from './matchmaking-regions'
import {
  MAX_REPLAY_FILE_BYTES,
  MAX_VIEWER_DEMO_BYTES,
  VIEWER_DEMO_PROTOCOLS,
  demoNetProtocol,
  readReplayHud,
  replayFileKey,
  replayHudUrl,
  type ReplayDemo,
  type ReplayStorageStatus,
  isReplayGame,
  replayServerFilePath
} from '../shared/replay-viewer'

// The launcher side of the in-app replay viewer: the recording from the API,
// and game files from the player's own CS 1.6 folder, then from the API.
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object'

const bearer = (): string => {
  const token = getSessionToken()
  if (!token) throw new Error('Sign in first.')
  return token
}

/** Reads a response body up to `limit` bytes, or null when it is larger. */
async function readLimited(response: Response, limit: number): Promise<Uint8Array | null> {
  if (!response.body) return null
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body.cancel()
    return null
  }
  const reader = response.body.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const part = await reader.read()
    if (part.done) break
    size += part.value.length
    if (size > limit) {
      await reader.cancel()
      return null
    }
    parts.push(part.value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const part of parts) {
    bytes.set(part, offset)
    offset += part.length
  }
  return bytes
}

const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

export async function replayViewerDemo(matchId: unknown): Promise<ReplayDemo> {
  if (typeof matchId !== 'string' || !uuid.test(matchId)) throw new Error('Invalid match')
  const token = bearer()
  // A replay watched before opens from this device, also after the service deleted its copy.
  const accountId = getSessionPlayerId()
  const saved = await readSavedReplay(accountId, matchId)
  if (saved) return saved
  const origin = await resolvePreferredMatchmakingApiUrl()
  const info = await fetch(new URL(`/profile/matches/${matchId}/demo`, origin), {
    headers: { authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  })
  if (!info.ok)
    throw new Error(
      info.status === 409
        ? 'MATCH_DEMO_BUSY'
        : info.status === 404
          ? 'MATCH_DEMO_UNAVAILABLE'
          : 'MATCH_DEMO_ACCESS_FAILED'
    )
  const value: unknown = await info.json()
  if (!object(value) || value.status !== 'READY' || typeof value.downloadUrl !== 'string')
    throw new Error('MATCH_DEMO_UNAVAILABLE')
  // The account's token travels with the download, so only the service's own APIs qualify.
  const url = new URL(value.downloadUrl)
  const origins = new Set([
    new URL(API_BASE_URL).origin,
    new URL(origin).origin,
    ...(await getMatchmakingNodes()).map((node) => new URL(node.publicApiUrl).origin)
  ])
  if (
    !origins.has(url.origin) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== `/profile/matches/${matchId}/demo/file` ||
    (url.protocol !== 'https:' && url.origin !== new URL(API_BASE_URL).origin)
  )
    throw new Error('MATCH_DEMO_UNAVAILABLE')
  const download = await fetch(url, {
    headers: { authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(180000)
  })
  if (!download.ok)
    throw new Error(download.status === 409 ? 'MATCH_DEMO_BUSY' : 'MATCH_DEMO_UNAVAILABLE')
  const bytes = await readLimited(download, MAX_VIEWER_DEMO_BYTES)
  if (!bytes) throw new Error('MATCH_DEMO_UNAVAILABLE')
  const protocol = demoNetProtocol(bytes)
  if (protocol === null) throw new Error('MATCH_DEMO_UNAVAILABLE')
  if (!VIEWER_DEMO_PROTOCOLS.includes(protocol)) throw new Error('MATCH_DEMO_VIEWER_UNSUPPORTED')
  const replay = { demo: toArrayBuffer(bytes), hud: await replayHud(url, token) }
  await saveReplay(accountId, matchId, replay)
    .then(() => savedGames.saved(accountId, matchId))
    .catch((error) =>
      console.warn('[ReplayViewer] Could not save the replay on this device', error)
    )
  return replay
}

/**
 * An anti-cheat recording for the in-app viewer, for administrators. It is
 * not saved on the device and has no money and armor log.
 */
export async function replayViewerAdminDemo(recordingId: unknown): Promise<ReplayDemo> {
  if (typeof recordingId !== 'string' || !uuid.test(recordingId))
    throw new Error('Invalid recording')
  const token = bearer()
  const get = (path: string): Promise<Response> =>
    fetch(new URL(path, API_BASE_URL), {
      headers: { authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(15000)
    })
  // The same rule as playback in the game: not while queued or in a match.
  const permission = await get('/admin/anti-cheat/demo-playback-permission')
  await permission.body?.cancel()
  if (!permission.ok)
    throw new Error(permission.status === 409 ? 'MATCH_DEMO_BUSY' : 'MATCH_DEMO_ACCESS_FAILED')
  const info = await get(`/admin/anti-cheat/recordings/${recordingId}/download`)
  if (!info.ok) {
    await info.body?.cancel()
    throw new Error(info.status === 404 ? 'MATCH_DEMO_UNAVAILABLE' : 'MATCH_DEMO_ACCESS_FAILED')
  }
  const value: unknown = await info.json()
  if (!object(value) || value.status !== 'READY' || typeof value.downloadUrl !== 'string')
    throw new Error('MATCH_DEMO_UNAVAILABLE')
  // The account's token travels with the download, so only the service's own APIs qualify.
  const url = new URL(value.downloadUrl)
  const origins = new Set([
    new URL(API_BASE_URL).origin,
    ...(await getMatchmakingNodes()).map((node) => new URL(node.publicApiUrl).origin)
  ])
  if (
    !origins.has(url.origin) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== `/admin/anti-cheat/recordings/${recordingId}/file` ||
    (url.protocol !== 'https:' && url.origin !== new URL(API_BASE_URL).origin)
  )
    throw new Error('MATCH_DEMO_UNAVAILABLE')
  const download = await fetch(url, {
    headers: { authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(180000)
  })
  if (!download.ok) {
    await download.body?.cancel()
    throw new Error('MATCH_DEMO_UNAVAILABLE')
  }
  const bytes = await readLimited(download, MAX_VIEWER_DEMO_BYTES)
  if (!bytes) throw new Error('MATCH_DEMO_UNAVAILABLE')
  const protocol = demoNetProtocol(bytes)
  if (protocol === null) throw new Error('MATCH_DEMO_UNAVAILABLE')
  if (!VIEWER_DEMO_PROTOCOLS.includes(protocol)) throw new Error('MATCH_DEMO_VIEWER_UNSUPPORTED')
  return { demo: toArrayBuffer(bytes), hud: null }
}

export const replayViewerSavedMatches = (): Promise<string[]> =>
  savedReplayIds(getSessionPlayerId())

export const replayViewerSavedGames = (): Promise<RecentGame[]> =>
  savedGames.games(getSessionPlayerId())

export async function replayViewerSavedPicture(matchId: unknown): Promise<ArrayBuffer | null> {
  if (typeof matchId !== 'string' || !uuid.test(matchId)) throw new Error('Invalid match')
  return savedGames.picture(getSessionPlayerId(), matchId)
}

export const replayViewerStorage = replayStorageStatus

export const replayViewerSetStorage = (value: unknown): Promise<ReplayStorageStatus> =>
  setReplayStorage(getSessionPlayerId(), value)

/** Money and armor for the HUD; the replay plays without them. */
async function replayHud(demoUrl: URL, token: string): Promise<string | null> {
  const url = replayHudUrl(demoUrl)
  if (!url) return null
  try {
    return await readReplayHud(
      await fetch(url, {
        headers: { authorization: `Bearer ${token}` },
        redirect: 'error',
        signal: AbortSignal.timeout(30000)
      })
    )
  } catch {
    return null
  }
}

/** The CS 1.6 folder that holds `cstrike` and `valve`, or null when none is chosen. */
async function gameRoot(): Promise<string | null> {
  try {
    if (usesWindowsXash()) return await realpath(windowsXashRoot())
    if (process.platform === 'darwin')
      return await macGameDataRoot((await getGameSettings()).cs16FolderPath)
    const executable = await getSavedCs16Executable()
    return executable && isAbsolute(executable) ? dirname(await realpath(executable)) : null
  } catch {
    return null
  }
}

/** Mod folders in the order the engine searches them. */
const SEARCH_FOLDERS = ['cstrike_addon', 'cstrike_downloads', 'cstrike', 'valve']

/** Finds `key` under `root` ignoring case, as GoldSrc does; Linux installs keep mixed-case names. */
async function findIgnoringCase(root: string, key: string): Promise<string | null> {
  let path = root
  for (const part of key.split('/')) {
    const names = await readdir(path).catch(() => null)
    const name = names?.find((candidate) => candidate.toLowerCase() === part)
    if (!name) return null
    path = join(path, name)
  }
  return path
}

export async function replayViewerLocalFile(
  path: unknown,
  game: unknown = 'cs16'
): Promise<ArrayBuffer | null> {
  const key = replayFileKey(path)
  if (!key || !isReplayGame(game)) return null
  // A CS 1.3 recording reads the CS 1.3 game only: never a CS 1.6 model in its place.
  const legacy = game === 'cs13' ? await legacyGameFolders() : null
  const root =
    game === 'cs13' ? legacy && (await realpath(legacy.root).catch(() => null)) : await gameRoot()
  if (!root) return null
  for (const folder of legacy ? [legacy.mod, 'valve'] : SEARCH_FOLDERS) {
    const base = await realpath(join(root, folder)).catch(() => null)
    const found = base && (await findIgnoringCase(base, key))
    if (!base || !found) continue
    // A link inside the game folder must not lead out of it.
    const file = await realpath(found).catch(() => null)
    const inside = file && relative(base, file)
    if (!file || !inside || inside.startsWith('..') || isAbsolute(inside)) continue
    const info = await stat(file).catch(() => null)
    if (!info?.isFile() || info.size < 1 || info.size > MAX_REPLAY_FILE_BYTES) continue
    return toArrayBuffer(await readFile(file))
  }
  return null
}

export async function replayViewerServerFile(
  path: unknown,
  game: unknown = 'cs16'
): Promise<ArrayBuffer | null> {
  const key = replayFileKey(path)
  if (!key || !isReplayGame(game)) return null
  const response = await fetch(
    new URL(replayServerFilePath(key, game), await resolvePreferredMatchmakingApiUrl()),
    {
      headers: { authorization: `Bearer ${bearer()}` },
      redirect: 'error',
      signal: AbortSignal.timeout(60000)
    }
  ).catch(() => null)
  if (!response?.ok) {
    await response?.body?.cancel()
    return null
  }
  const bytes = await readLimited(response, MAX_REPLAY_FILE_BYTES)
  return bytes ? toArrayBuffer(bytes) : null
}
