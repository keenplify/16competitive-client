// Watching a match while it is played. The service serves the match's own
// recording some minutes behind, so nobody joins the match server. The
// launcher and the website implement the same API.

export const LIVE_WATCH_CHANNELS = {
  games: 'live-watch:games',
  recent: 'live-watch:recent',
  part: 'live-watch:part',
  status: 'live-watch:status',
  shot: 'live-watch:shot',
  sendShot: 'live-watch:send-shot'
} as const

export interface LiveGame {
  id: string
  map: string
  mode: string
  region: string
  /** ISO time the match went live, or null when unknown. */
  startedAt: string | null
  /** Where this match's feed is served: the API of the node that records it. */
  feedUrl: string
  /** Average MMR of the players; null for games that are not ranked. */
  averageMmr: number | null
}

export interface LiveGameList {
  /** How far behind the match every viewer is, in seconds. */
  delaySeconds: number
  games: LiveGame[]
}

/** A finished match whose replay the service still holds. */
export interface RecentGame {
  id: string
  map: string
  mode: string
  region: string
  /** ISO time the match ended. */
  completedAt: string
  /** The final score of the two teams, or null when it was not stored. */
  score: { teamA: number; teamB: number } | null
  /** Average MMR of the players; null for games that are not ranked. */
  averageMmr: number | null
  /** Account name of the match's top scorer, who the replay opens on; null when unknown. */
  topPlayer: string | null
  /** Where the match's pictures are served; null when the service gave no address. */
  feedUrl: string | null
}

export interface RecentGameList {
  games: RecentGame[]
  /** Pass it back to get the games before these; null when there are none. */
  next: string | null
}

/** How many recent games one request asks for: one row of the list. */
export const RECENT_PAGE = 3
/** The most one request may ask for. */
export const MAX_RECENT_PAGE = 12

export type LiveFeedKind = 'demo' | 'hud'

export interface LiveFeedPart {
  /** Names the recording file; when it changes, start over from byte 0. */
  file: string
  /** How far the file may be read right now. */
  available: number
  bytes: ArrayBuffer
  /** True when `available` is the end of the finished recording. */
  final: boolean
}

/** What is needed to fetch a game's picture. */
export type PicturedGame = Pick<LiveGame, 'id' | 'feedUrl'>

/** The same, from an untrusted value; the address itself is checked by `liveFeedUrl`. */
export function parsePicturedGame(value: unknown): PicturedGame | null {
  if (!object(value)) return null
  const id = text(value.id, 36)
  const feedUrl = text(value.feedUrl, 512)
  return id && UUID.test(id) && feedUrl ? { id, feedUrl } : null
}

export interface LiveWatchApi {
  /** Matches that can be watched now. */
  games(): Promise<LiveGameList>
  /**
   * One row of finished matches that can be replayed, newest first; `before`
   * is the `next` of the row above, or null for the newest.
   */
  recent(before: string | null): Promise<RecentGameList>
  /**
   * The next bytes of a live match's recording or money log from `from`;
   * `bytes` is empty when nothing new is available yet. Null once the match
   * has ended. Rejects with LIVE_WATCH_UNAVAILABLE when it cannot be watched.
   */
  part(game: LiveGame, kind: LiveFeedKind, from: number): Promise<LiveFeedPart | null>
  /** What a game's card shows; null when the service has nothing for it. */
  status(game: LiveGame): Promise<LiveGameStatus | null>
  /**
   * A picture viewers shared of the game (WebP), or null: the last one while it
   * is watched live, else one of up to five from random points of the match.
   */
  shot(game: PicturedGame): Promise<ArrayBuffer | null>
  /**
   * Shares this device's own frame of a game it is watching (WebP), for the
   * cards of everyone else. The service keeps it for a short while.
   */
  sendShot(game: PicturedGame, picture: ArrayBuffer): Promise<void>
}

export interface LiveGameStatus {
  /** The score as the delayed feed has it, or null when unknown. */
  score: { ct: number; t: number; round: number } | null
  /** Changes when a viewer shared a newer picture; null when there is none. */
  shotAt: number | null
}

/** The largest picture a viewer may share. */
export const MAX_LIVE_SHOT_BYTES = 96 * 1024

export function parseLiveGameStatus(value: unknown): LiveGameStatus | null {
  if (!object(value)) return null
  const whole = (entry: unknown): entry is number =>
    typeof entry === 'number' && Number.isInteger(entry) && entry >= 0 && entry <= 999
  const score =
    object(value.score) && whole(value.score.ct) && whole(value.score.t) && whole(value.score.round)
      ? { ct: value.score.ct, t: value.score.t, round: value.score.round }
      : null
  const shotAt =
    typeof value.shotAt === 'number' && Number.isSafeInteger(value.shotAt) && value.shotAt > 0
      ? value.shotAt
      : null
  return { score, shotAt }
}

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.length <= max ? value : null

/** One game from the service's list, or null when a field is not as expected. */
export function parseLiveGame(value: unknown): LiveGame | null {
  if (!object(value)) return null
  const id = text(value.id, 36)
  const map = text(value.map, 64)
  const mode = text(value.mode, 32)
  const region = text(value.region, 32)
  const feedUrl = text(value.feedUrl, 512)
  if (!id || !UUID.test(id) || map === null || !mode || region === null || !feedUrl) return null
  if (!/^[A-Za-z0-9_-]*$/.test(map) || !/^[A-Za-z0-9_-]+$/.test(mode)) return null
  const startedAt =
    typeof value.startedAt === 'string' && Number.isFinite(Date.parse(value.startedAt))
      ? value.startedAt
      : null
  const averageMmr =
    typeof value.averageMmr === 'number' && Number.isFinite(value.averageMmr)
      ? Math.round(value.averageMmr)
      : null
  return { id, map, mode, region, startedAt, feedUrl, averageMmr }
}

const isoTime = (value: unknown): string | null =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value))
    ? value
    : null

/** The service's list of recent games; entries that are not as expected are left out. */
export function parseRecentGames(value: unknown): RecentGameList {
  if (!object(value) || !Array.isArray(value.games)) throw new Error('LIVE_WATCH_UNAVAILABLE')
  const whole = (entry: unknown): entry is number =>
    typeof entry === 'number' && Number.isInteger(entry) && entry >= 0 && entry <= 999
  const games = value.games.slice(0, MAX_RECENT_PAGE).flatMap((entry): RecentGame[] => {
    // The same checks as a live game; a finished one has no feed to read.
    const game = object(entry)
      ? parseLiveGame({ ...entry, feedUrl: 'none', startedAt: null })
      : null
    const completedAt = object(entry) ? isoTime(entry.completedAt) : null
    if (!game || !completedAt || !object(entry)) return []
    const score =
      object(entry.score) && whole(entry.score.teamA) && whole(entry.score.teamB)
        ? { teamA: entry.score.teamA, teamB: entry.score.teamB }
        : null
    return [
      {
        id: game.id,
        map: game.map,
        mode: game.mode,
        region: game.region,
        completedAt,
        score,
        averageMmr: game.averageMmr,
        topPlayer: text(entry.topPlayer, 64) || null,
        feedUrl: text(entry.feedUrl, 512) || null
      }
    ]
  })
  return { games, next: isoTime(value.next) }
}

/** The path that lists recent games, one row by default; throws when `before` is not a time. */
export function recentGamesPath(before: unknown, limit = RECENT_PAGE): string {
  if (before === null) return `/live-watch/recent?limit=${limit}`
  const time = isoTime(before)
  if (!time) throw new Error('LIVE_WATCH_UNAVAILABLE')
  return `/live-watch/recent?limit=${limit}&before=${encodeURIComponent(new Date(time).toISOString())}`
}

export function parseLiveGames(value: unknown): LiveGameList {
  if (!object(value) || !Array.isArray(value.games)) throw new Error('LIVE_WATCH_UNAVAILABLE')
  const delay = typeof value.delaySeconds === 'number' ? value.delaySeconds : NaN
  return {
    delaySeconds: Number.isFinite(delay) && delay >= 0 && delay <= 3600 ? delay : 300,
    games: value.games.slice(0, 50).flatMap((entry) => parseLiveGame(entry) ?? [])
  }
}

/**
 * The address of one part of a game's feed. The account's token travels with
 * the request, so the feed must be on one of the service's own APIs, over
 * HTTPS unless it is the API the client already talks to, and at exactly the
 * path of that match. Throws LIVE_WATCH_UNAVAILABLE otherwise.
 */
export function liveFeedPartUrl(
  game: Pick<LiveGame, 'id' | 'feedUrl'>,
  kind: LiveFeedKind,
  from: number,
  apiOrigin: string,
  trustedOrigin: (origin: string) => boolean
): URL {
  if (kind !== 'demo' && kind !== 'hud') throw new Error('LIVE_WATCH_UNAVAILABLE')
  if (!Number.isSafeInteger(from) || from < 0) throw new Error('LIVE_WATCH_UNAVAILABLE')
  const part = liveFeedUrl(game, kind, apiOrigin, trustedOrigin)
  part.searchParams.set('from', String(from))
  return part
}

/** The address of a game's card status or shared picture, under the same rules. */
export function liveFeedUrl(
  game: Pick<LiveGame, 'id' | 'feedUrl'>,
  leaf: LiveFeedKind | 'status' | 'shot',
  apiOrigin: string,
  trustedOrigin: (origin: string) => boolean
): URL {
  if (!UUID.test(game.id) || !['demo', 'hud', 'status', 'shot'].includes(leaf))
    throw new Error('LIVE_WATCH_UNAVAILABLE')
  let url: URL
  try {
    url = new URL(game.feedUrl)
  } catch {
    throw new Error('LIVE_WATCH_UNAVAILABLE')
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== `/live-watch/${game.id}` ||
    !(url.origin === apiOrigin || trustedOrigin(url.origin)) ||
    (url.protocol !== 'https:' && url.origin !== apiOrigin)
  )
    throw new Error('LIVE_WATCH_UNAVAILABLE')
  return new URL(`${url.pathname}/${leaf}`, url.origin)
}

/** Reads the answer to a part request. Null means the match has ended. */
export async function readLiveFeedPart(
  response: Response,
  maxBytes: number
): Promise<LiveFeedPart | null> {
  if (response.status === 410) {
    await response.body?.cancel()
    return null
  }
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('LIVE_WATCH_UNAVAILABLE')
  }
  const available = Number(response.headers.get('x-live-available'))
  const file = response.headers.get('x-live-file') ?? ''
  const bytes = await response.arrayBuffer()
  if (
    !Number.isSafeInteger(available) ||
    available < 0 ||
    file.length > 200 ||
    bytes.byteLength > maxBytes
  )
    throw new Error('LIVE_WATCH_UNAVAILABLE')
  return { file, available, bytes, final: response.headers.get('x-live-final') === '1' }
}

/** The most one part may carry; the service sends less. */
export const MAX_LIVE_PART_BYTES = 8 * 1024 * 1024

/**
 * Puts matches that finished since the list was loaded on top of it. When none
 * of the newest page is in the list, more ended than one page holds, so the
 * list starts over from that page rather than hiding the ones in between.
 */
export function mergeNewestGames(
  shown: RecentGame[],
  next: string | null,
  newest: RecentGameList
): RecentGameList {
  const known = new Set(shown.map((game) => game.id))
  const added = newest.games.filter((game) => !known.has(game.id))
  if (added.length === 0) return { games: shown, next }
  if (added.length === newest.games.length && newest.next !== null) return newest
  const games = [...added, ...shown].sort(
    (left, right) => Date.parse(right.completedAt) - Date.parse(left.completedAt)
  )
  return { games, next: shown.length > 0 ? next : newest.next }
}
