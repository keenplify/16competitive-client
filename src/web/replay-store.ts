import {
  MAX_REPLAY_HUD_BYTES,
  VIEWER_DEMO_PROTOCOLS,
  bytesOverStorageLimit,
  demoNetProtocol,
  parseReplayStorage,
  savedReplaysToDrop,
  storageUsedPercent,
  type ReplayDemo,
  type ReplayStoragePreference,
  type ReplayStorageStatus
} from '../shared/replay-viewer'

// Replays watched on the website, kept in the browser's cache storage so they
// still open after the service deletes its copy. The launcher keeps its own in
// its data folder (src/main/replay-store.ts). Browsers give a site less room
// than a disk folder and the demos are stored as they are, so fewer are kept.
const CACHE = '16c-saved-replays-v1'
const MAX_SAVED_WEB_REPLAYS = 8
const id = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i

const key = (accountId: string, matchId: string, part: 'demo' | 'hud' | 'used'): string =>
  `${location.origin}/__saved-replays/${accountId.toLowerCase()}/${matchId.toLowerCase()}/${part}`

const open = async (accountId: string | null): Promise<Cache | null> => {
  if (!accountId || !id.test(accountId) || !('caches' in globalThis)) return null
  return caches.open(CACHE).catch(() => null)
}

const savedIn = async (cache: Cache, accountId: string): Promise<string[]> => {
  const prefix = `${location.origin}/__saved-replays/${accountId.toLowerCase()}/`
  return (await cache.keys())
    .map((request) => request.url)
    .filter((url) => url.startsWith(prefix) && url.endsWith('/demo'))
    .map((url) => url.slice(prefix.length, -'/demo'.length))
    .filter((matchId) => id.test(matchId))
}

// The player's choice of how long replays stay, for this browser.
const PREFERENCE = '16c-replay-storage'
const SIZE = 'x-replay-bytes'

const readPreference = (): ReplayStoragePreference => {
  try {
    return parseReplayStorage(JSON.parse(localStorage.getItem(PREFERENCE) ?? 'null'))
  } catch {
    return parseReplayStorage(null)
  }
}

/** The room the browser gives this site and how much of it is free. */
const space = async (): Promise<{ total: number; free: number } | null> => {
  try {
    const { quota, usage } = await navigator.storage.estimate()
    if (!quota || usage === undefined) return null
    return { total: quota, free: Math.max(0, quota - usage) }
  } catch {
    return null
  }
}

/**
 * Deletes replays not opened for as long as the player chose, the least
 * recently used beyond the limit and, while the site's storage is fuller than
 * the player's limit, the oldest of the rest.
 */
const prune = async (cache: Cache, accountId: string): Promise<string[]> => {
  const saved = await Promise.all(
    (await savedIn(cache, accountId)).map(async (savedId) => ({
      matchId: savedId,
      usedAt: Number(await (await cache.match(key(accountId, savedId, 'used')))?.text()) || 0,
      // Written with the replay; one saved before this has no size and counts as 0.
      bytes: Number((await cache.match(key(accountId, savedId, 'demo')))?.headers.get(SIZE)) || 0
    }))
  )
  const preference = readPreference()
  const room = await space()
  const drop = new Set(
    savedReplaysToDrop(saved, MAX_SAVED_WEB_REPLAYS, {
      keepDays: preference.keepDays,
      bytesToFree: room
        ? bytesOverStorageLimit(room.total, room.free, preference.storageLimitPercent)
        : 0
    })
  )
  for (const matchId of drop)
    for (const part of ['demo', 'hud', 'used'] as const)
      await cache.delete(key(accountId, matchId, part))
  return saved.map((entry) => entry.matchId).filter((matchId) => !drop.has(matchId))
}

/** Match IDs of the replays saved in this browser for this account, after the old ones are deleted. */
export async function savedWebReplayIds(accountId: string | null): Promise<string[]> {
  const cache = await open(accountId)
  return cache && accountId ? prune(cache, accountId).catch(() => []) : []
}

/** The player's replay storage choice and how full the site's storage is. */
export async function webReplayStorageStatus(): Promise<ReplayStorageStatus> {
  const room = await space()
  return {
    preference: readPreference(),
    usedPercent: room ? storageUsedPercent(room.total, room.free) : null
  }
}

/** Saves the choice and applies it to this account's saved replays at once. */
export async function setWebReplayStorage(
  accountId: string | null,
  value: unknown
): Promise<ReplayStorageStatus> {
  localStorage.setItem(PREFERENCE, JSON.stringify(parseReplayStorage(value)))
  await savedWebReplayIds(accountId)
  return webReplayStorageStatus()
}

/** The saved replay, or null when there is none or it is not a usable demo. */
export async function readSavedWebReplay(
  accountId: string | null,
  matchId: string
): Promise<ReplayDemo | null> {
  const cache = await open(accountId)
  if (!cache || !accountId || !id.test(matchId)) return null
  try {
    const stored = await cache.match(key(accountId, matchId, 'demo'))
    if (!stored) return null
    const demo = await stored.arrayBuffer()
    const protocol = demoNetProtocol(new Uint8Array(demo))
    if (protocol === null || !VIEWER_DEMO_PROTOCOLS.includes(protocol)) return null
    const hud = await (await cache.match(key(accountId, matchId, 'hud')))?.text()
    // The newest-used replays are the ones kept.
    await cache.put(key(accountId, matchId, 'used'), new Response(String(Date.now())))
    return { demo, hud: hud && hud.length <= MAX_REPLAY_HUD_BYTES ? hud : null }
  } catch {
    return null
  }
}

/** Saves a downloaded replay, then deletes the old ones and those beyond the limit. */
export async function saveWebReplay(
  accountId: string | null,
  matchId: string,
  replay: ReplayDemo
): Promise<void> {
  const cache = await open(accountId)
  if (!cache || !accountId || !id.test(matchId)) return
  // A copy, because the viewer takes the original buffer.
  await cache.put(
    key(accountId, matchId, 'demo'),
    new Response(replay.demo.slice(0), { headers: { [SIZE]: String(replay.demo.byteLength) } })
  )
  if (replay.hud) await cache.put(key(accountId, matchId, 'hud'), new Response(replay.hud))
  else await cache.delete(key(accountId, matchId, 'hud'))
  await cache.put(key(accountId, matchId, 'used'), new Response(String(Date.now())))
  await prune(cache, accountId)
}
