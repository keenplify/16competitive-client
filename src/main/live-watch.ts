// The launcher side of watching a live match: the list of games and the
// parts of a game's delayed feed, fetched with the signed-in account.
import { getSessionToken } from './auth'
import { API_BASE_URL } from './config'
import { getMatchmakingNodes } from './matchmaking-regions'
import {
  MAX_LIVE_PART_BYTES,
  liveFeedPartUrl,
  parseLiveGame,
  parseLiveGames,
  readLiveFeedPart,
  type LiveFeedPart,
  type LiveGameList
} from '../shared/live-watch'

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
