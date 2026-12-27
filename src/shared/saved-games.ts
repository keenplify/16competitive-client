import {
  MAX_RECENT_PAGE,
  parseRecentGames,
  type RecentGame,
  type RecentGameList
} from './live-watch.ts'

// Replays saved on this device outlive the service's copy, and so does their
// place in the Watch list: the match's details and up to five of its card
// pictures are kept beside the recording and deleted with it. The launcher
// and the website share this; each brings its own storage.

/** Pictures kept of one match, as many as the service keeps. */
export const MAX_SAVED_PICTURES = 5
/** Pages asked for when a saved replay has no details yet: older saves, or one opened from a profile. */
const MAX_BACKFILL_PAGES = 10
/** What was seen lately is remembered, because a replay is saved after its card was shown. */
const MAX_SEEN_GAMES = 200
const MAX_SEEN_PICTURES = 60

export interface SavedGameStorage {
  /** Match IDs with a recording saved for this account. */
  ids(accountId: string): Promise<string[]>
  readDetails(accountId: string, matchId: string): Promise<unknown>
  writeDetails(accountId: string, matchId: string, game: RecentGame): Promise<void>
  /** The kept pictures, slots 0 up. */
  readPictures(accountId: string, matchId: string): Promise<ArrayBuffer[]>
  writePicture(accountId: string, matchId: string, slot: number, bytes: ArrayBuffer): Promise<void>
}

export interface SavedGames {
  /** Matches the service listed: the details of those saved here are kept. */
  seen(accountId: string | null, games: readonly RecentGame[]): Promise<void>
  /** A picture the service gave for a match: kept when the match is saved here. */
  seenPicture(accountId: string | null, matchId: string, bytes: ArrayBuffer): Promise<void>
  /** A recording was just saved: what is known of its match is kept with it. */
  saved(accountId: string | null, matchId: string): Promise<void>
  /** The saved matches whose details are known, newest first. */
  games(accountId: string | null): Promise<RecentGame[]>
  /** One of the kept pictures of a match at random, or null. */
  picture(accountId: string | null, matchId: string): Promise<ArrayBuffer | null>
}

const newestFirst = (left: RecentGame, right: RecentGame): number =>
  Date.parse(right.completedAt) - Date.parse(left.completedAt)

const same = (left: ArrayBuffer, right: ArrayBuffer): boolean => {
  if (left.byteLength !== right.byteLength) return false
  const a = new Uint8Array(left)
  const b = new Uint8Array(right)
  return a.every((byte, index) => byte === b[index])
}

const remember = <T>(map: Map<string, T>, key: string, value: T, limit: number): void => {
  map.delete(key)
  map.set(key, value)
  if (map.size > limit) map.delete(map.keys().next().value as string)
}

export function createSavedGames(
  storage: SavedGameStorage,
  /** One page of the service's list, the largest it gives. */
  page: (before: string | null, limit: number) => Promise<RecentGameList>
): SavedGames {
  const games = new Map<string, RecentGame>()
  const pictures = new Map<string, ArrayBuffer>()
  /** Accounts whose saved matches without details were looked up in the service's list. */
  const lookedUp = new Set<string>()

  const details = async (accountId: string, matchId: string): Promise<RecentGame | null> => {
    const stored = await storage.readDetails(accountId, matchId).catch(() => null)
    const game = parseRecentGames({ games: [stored] }).games[0]
    return game?.id.toLowerCase() === matchId.toLowerCase() ? game : null
  }
  const keepDetails = async (accountId: string, game: RecentGame): Promise<void> => {
    const before = await details(accountId, game.id)
    if (JSON.stringify(before) !== JSON.stringify(game))
      await storage.writeDetails(accountId, game.id, game)
  }
  const keepPicture = async (
    accountId: string,
    matchId: string,
    bytes: ArrayBuffer
  ): Promise<void> => {
    const kept = await storage.readPictures(accountId, matchId)
    if (kept.length >= MAX_SAVED_PICTURES || kept.some((picture) => same(picture, bytes))) return
    await storage.writePicture(accountId, matchId, kept.length, bytes)
  }
  const seen: SavedGames['seen'] = async (accountId, listed) => {
    for (const game of listed) remember(games, game.id.toLowerCase(), game, MAX_SEEN_GAMES)
    if (!accountId || listed.length === 0) return
    const ids = new Set(await storage.ids(accountId))
    for (const game of listed)
      if (ids.has(game.id.toLowerCase())) await keepDetails(accountId, game)
  }
  const lookUp = async (accountId: string, missing: Set<string>): Promise<void> => {
    let before: string | null = null
    for (let count = 0; count < MAX_BACKFILL_PAGES && missing.size > 0; count++) {
      const list = await page(before, MAX_RECENT_PAGE)
      await seen(accountId, list.games)
      for (const game of list.games) missing.delete(game.id.toLowerCase())
      if (!list.next) return
      before = list.next
    }
  }

  return {
    seen,
    seenPicture: async (accountId, matchId, bytes) => {
      const id = matchId.toLowerCase()
      remember(pictures, id, bytes, MAX_SEEN_PICTURES)
      if (accountId && (await storage.ids(accountId)).includes(id))
        await keepPicture(accountId, id, bytes)
    },
    saved: async (accountId, matchId) => {
      const id = matchId.toLowerCase()
      if (!accountId) return
      const game = games.get(id)
      if (game) await keepDetails(accountId, game)
      // Looked up the next time the list is shown.
      else lookedUp.delete(accountId)
      const picture = pictures.get(id)
      if (picture) await keepPicture(accountId, id, picture)
    },
    games: async (accountId) => {
      if (!accountId) return []
      const ids = await storage.ids(accountId)
      const found = await Promise.all(ids.map((id) => details(accountId, id)))
      const missing = new Set(ids.filter((_, index) => !found[index]))
      if (missing.size > 0 && !lookedUp.has(accountId)) {
        lookedUp.add(accountId)
        // Not waited for: the list shows what is known and has the rest next time.
        void lookUp(accountId, missing).catch(() => lookedUp.delete(accountId))
      }
      return found.filter((game): game is RecentGame => game !== null).sort(newestFirst)
    },
    picture: async (accountId, matchId) => {
      if (!accountId) return null
      const kept = await storage.readPictures(accountId, matchId.toLowerCase())
      return kept[Math.floor(Math.random() * kept.length)] ?? null
    }
  }
}

/**
 * The finished matches to show: the service's, plus those saved on this device
 * that it no longer lists. A saved match older than the last row shown waits,
 * as the service may still list it further down; at the end of the list
 * (`next` null) every saved match is in.
 */
export function withSavedGames(
  recent: RecentGame[],
  next: string | null | undefined,
  saved: readonly RecentGame[]
): RecentGame[] {
  if (next === undefined) return recent
  const listed = new Set(recent.map((game) => game.id))
  const oldest = next === null ? -Infinity : Date.parse(next)
  const added = saved.filter(
    (game) => !listed.has(game.id) && Date.parse(game.completedAt) >= oldest
  )
  return added.length === 0 ? recent : [...recent, ...added].sort(newestFirst)
}
