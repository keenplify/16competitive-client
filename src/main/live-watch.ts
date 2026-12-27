// The launcher side of watching a live match: the list of games and the
// parts of a game's delayed feed, fetched with the signed-in account.
import { getSessionPlayerId, getSessionToken } from './auth'
import { API_BASE_URL } from './config'
import { getMatchmakingNodes } from './matchmaking-regions'
import {
  MAX_LIVE_PART_BYTES,
  MAX_LIVE_SHOT_BYTES,
  liveFeedPartUrl,
  liveFeedUrl,
  parseLiveGameStatus,
  parseLiveGame,
  parsePicturedGame,
  parseLiveGames,
  parseRecentGames,
  recentGamesPath,
  readLiveFeedPart,
  type LiveFeedPart,
  type LiveGameStatus,
  type LiveGameList,
  type RecentGameList
} from '../shared/live-watch'
import { createSavedGames } from '../shared/saved-games'
import { savedGameStorage } from './replay-store'

const bearer = (): string => {
  const token = getSessionToken()
  if (!token) throw new Error('Sign in first.')
  return token
}

export async function liveWatchGames(): Promise<LiveGameList> {
  const response = await fetch(new URL('/live-watch', API_BASE_URL), {
    headers: { authorization: `Bearer ${bearer()}` },
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('LIVE_WATCH_UNAVAILABLE')
  }
  return parseLiveGames(await response.json())
}

async function recentPage(before: unknown, limit?: number): Promise<RecentGameList> {
  const response = await fetch(new URL(recentGamesPath(before, limit), API_BASE_URL), {
    headers: { authorization: `Bearer ${bearer()}` },
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('LIVE_WATCH_UNAVAILABLE')
  }
  return parseRecentGames(await response.json())
}

/** The Watch list's record of the replays saved on this device. */
export const savedGames = createSavedGames(savedGameStorage, recentPage)

const notKept = (error: unknown): void =>
  console.warn('[LiveWatch] Could not keep a saved match for the Watch list', error)

export async function liveWatchRecent(before: unknown): Promise<RecentGameList> {
  const list = await recentPage(before)
  void savedGames.seen(getSessionPlayerId(), list.games).catch(notKept)
  return list
}

export async function liveWatchPart(
  game: unknown,
  kind: unknown,
  from: unknown
): Promise<LiveFeedPart | null> {
  const parsed = parseLiveGame(game)
  if (!parsed || (kind !== 'demo' && kind !== 'hud') || typeof from !== 'number')
    throw new Error('LIVE_WATCH_UNAVAILABLE')
  const origins = new Set(
    (await getMatchmakingNodes()).map((node) => new URL(node.publicApiUrl).origin)
  )
  const url = liveFeedPartUrl(parsed, kind, from, new URL(API_BASE_URL).origin, (origin) =>
    origins.has(origin)
  )
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${bearer()}` },
    redirect: 'error',
    signal: AbortSignal.timeout(30000)
  })
  return readLiveFeedPart(response, MAX_LIVE_PART_BYTES)
}

/** A request to the node that records the game, about its card. */
async function cardRequest(
  game: unknown,
  leaf: 'status' | 'shot',
  init: RequestInit = {}
): Promise<Response> {
  const parsed = parsePicturedGame(game)
  if (!parsed) throw new Error('LIVE_WATCH_UNAVAILABLE')
  const origins = new Set(
    (await getMatchmakingNodes()).map((node) => new URL(node.publicApiUrl).origin)
  )
  const url = liveFeedUrl(parsed, leaf, new URL(API_BASE_URL).origin, (origin) =>
    origins.has(origin)
  )
  return fetch(url, {
    ...init,
    headers: { ...init.headers, authorization: `Bearer ${bearer()}` },
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  })
}

export async function liveWatchStatus(game: unknown): Promise<LiveGameStatus | null> {
  const response = await cardRequest(game, 'status')
  if (!response.ok) {
    await response.body?.cancel()
    return null
  }
  return parseLiveGameStatus(await response.json())
}

export async function liveWatchShot(game: unknown): Promise<ArrayBuffer | null> {
  const response = await cardRequest(game, 'shot')
  if (!response.ok) {
    await response.body?.cancel()
    return null
  }
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_LIVE_SHOT_BYTES) return null
  const matchId = parsePicturedGame(game)?.id
  if (matchId) void savedGames.seenPicture(getSessionPlayerId(), matchId, bytes).catch(notKept)
  return bytes
}

export async function liveWatchSendShot(game: unknown, picture: unknown): Promise<void> {
  if (
    !(picture instanceof ArrayBuffer) ||
    picture.byteLength === 0 ||
    picture.byteLength > MAX_LIVE_SHOT_BYTES
  )
    throw new Error('LIVE_WATCH_UNAVAILABLE')
  const response = await cardRequest(game, 'shot', {
    method: 'POST',
    headers: { 'content-type': 'image/webp' },
    body: picture
  })
  await response.body?.cancel()
}
