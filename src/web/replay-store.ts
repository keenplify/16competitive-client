import {
  MAX_REPLAY_HUD_BYTES,
  VIEWER_DEMO_PROTOCOLS,
  demoNetProtocol,
  savedReplaysToDrop,
  type ReplayDemo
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

/** Match IDs of the replays saved in this browser for this account. */
export async function savedWebReplayIds(accountId: string | null): Promise<string[]> {
  const cache = await open(accountId)
  return cache && accountId ? savedIn(cache, accountId).catch(() => []) : []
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

/** Saves a downloaded replay and drops the least recently watched ones beyond the limit. */
export async function saveWebReplay(
  accountId: string | null,
  matchId: string,
  replay: ReplayDemo
): Promise<void> {
  const cache = await open(accountId)
  if (!cache || !accountId || !id.test(matchId)) return
  // A copy, because the viewer takes the original buffer.
  await cache.put(key(accountId, matchId, 'demo'), new Response(replay.demo.slice(0)))
  if (replay.hud) await cache.put(key(accountId, matchId, 'hud'), new Response(replay.hud))
  else await cache.delete(key(accountId, matchId, 'hud'))
  await cache.put(key(accountId, matchId, 'used'), new Response(String(Date.now())))

  const saved = await Promise.all(
    (await savedIn(cache, accountId)).map(async (savedId) => ({
      matchId: savedId,
      usedAt: Number(await (await cache.match(key(accountId, savedId, 'used')))?.text()) || 0
    }))
  )
  for (const drop of savedReplaysToDrop(saved, MAX_SAVED_WEB_REPLAYS))
    for (const part of ['demo', 'hud', 'used'] as const)
      await cache.delete(key(accountId, drop, part))
}
