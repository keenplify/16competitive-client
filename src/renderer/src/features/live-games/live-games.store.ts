import { create } from 'zustand'
import {
  mergeNewestGames,
  type LiveGame,
  type LiveGameStatus,
  type RecentGame
} from '../../../../shared/live-watch'
import { withSavedGames } from '../../../../shared/saved-games'

/** How often the list of live matches is asked for while someone looks at it. */
const REFRESH_MS = 30_000

/** What a game's card shows besides the list's own fields. */
export interface LiveGameCard {
  score: LiveGameStatus['score']
  /** A frame of the match: one a viewer shared, or this device's own. Else the map shows. */
  picture: string | null
}

interface LiveGamesState {
  games: LiveGame[]
  /** How far behind every viewer is, in seconds. */
  delaySeconds: number
  status: 'idle' | 'loading' | 'ready' | 'failed'
  /** When the list was last received, for how long each match has been going. */
  checkedAt: number
  cards: Record<string, LiveGameCard>
  /** Finished matches that can be replayed, newest first, as far as they were asked for. */
  recent: RecentGame[]
  /** Matches whose replay is saved on this device; they stay after the service deleted its copy. */
  saved: RecentGame[]
  /** A picture of each finished match, from a random point of it; without one the map shows. */
  recentPictures: Record<string, string>
  /** What to ask the next row with; null when there is nothing older, undefined before the first row. */
  recentNext: string | null | undefined
  recentLoading: boolean
  /** Asks for the next row of recent games; does nothing while one is on its way. */
  loadRecent: () => Promise<void>
  /** This device's own frame of a match it is watching; shown at once on its card. */
  setShot: (matchId: string, picture: string) => void
  /** Keeps the list fresh while a view shows it; every start needs its stop. */
  start: () => void
  stop: () => void
  refresh: () => Promise<void>
}

let watchers = 0
let timer = 0
/** The shared picture each card last fetched, so it is fetched again only when it changes. */
const fetchedShots = new Map<string, number>()
/** Finished matches whose picture was asked for. */
const askedPictures = new Set<string>()
const release = (picture: string | null | undefined): void => {
  if (picture?.startsWith('blob:')) URL.revokeObjectURL(picture)
}

/** The finished matches the list shows: the service's and those saved on this device. */
export const shownRecentGames = (
  state: Pick<LiveGamesState, 'recent' | 'recentNext' | 'saved'>
): RecentGame[] => withSavedGames(state.recent, state.recentNext, state.saved)

export const useLiveGamesStore = create<LiveGamesState>((set, get) => {
  const patch = (matchId: string, change: Partial<LiveGameCard>): void =>
    set((state) => {
      // A match that left the list keeps no card.
      if (!state.games.some((game) => game.id === matchId)) {
        release(change.picture)
        return {}
      }
      const before = state.cards[matchId] ?? { score: null, picture: null }
      if (change.picture !== undefined && change.picture !== before.picture) release(before.picture)
      return { cards: { ...state.cards, [matchId]: { ...before, ...change } } }
    })
  const loadCard = async (game: LiveGame): Promise<void> => {
    const status = await window.api.liveWatch.status(game).catch(() => null)
    if (!status) return
    patch(game.id, { score: status.score })
    if (status.shotAt === null || fetchedShots.get(game.id) === status.shotAt) return
    const bytes = await window.api.liveWatch.shot(game).catch(() => null)
    if (!bytes) return
    fetchedShots.set(game.id, status.shotAt)
    patch(game.id, { picture: URL.createObjectURL(new Blob([bytes], { type: 'image/webp' })) })
  }
  /**
   * Each finished match is asked for its picture once; one nobody watched live
   * has none. A saved replay's picture comes from this device when the service
   * no longer has any.
   */
  const loadPictures = async (): Promise<void> => {
    await Promise.all(
      shownRecentGames(get()).map(async ({ id, feedUrl }) => {
        if (askedPictures.has(id)) return
        askedPictures.add(id)
        const bytes =
          (feedUrl && (await window.api.liveWatch.shot({ id, feedUrl }).catch(() => null))) ||
          (await window.api.replayViewer.savedPicture(id).catch(() => null))
        if (!bytes) return
        const picture = URL.createObjectURL(new Blob([bytes], { type: 'image/webp' }))
        set((state) => ({ recentPictures: { ...state.recentPictures, [id]: picture } }))
      })
    )
  }
  const loadSaved = async (): Promise<void> => {
    const saved = await window.api.replayViewer.savedGames()
    // Unchanged lists keep their identity, so nothing is drawn again.
    if (JSON.stringify(saved) !== JSON.stringify(get().saved)) set({ saved })
    void loadPictures()
  }
  /** A match that ended leaves the live list; its replay joins the recent ones once it is stored. */
  const loadNewest = async (): Promise<void> => {
    // Before the first row arrives there is nothing to add to.
    if (get().recentNext === undefined) return
    const newest = await window.api.liveWatch.recent(null)
    set((state) => {
      if (state.recentNext === undefined) return {}
      const merged = mergeNewestGames(state.recent, state.recentNext, newest)
      if (merged.games === state.recent) return {}
      const finished = new Set(merged.games.map((game) => game.id))
      return {
        recent: merged.games,
        recentNext: merged.next,
        games: state.games.filter((game) => !finished.has(game.id)),
        checkedAt: Date.now()
      }
    })
    void loadPictures()
  }
  return {
    games: [],
    delaySeconds: 300,
    status: 'idle',
    checkedAt: 0,
    cards: {},
    recent: [],
    saved: [],
    recentPictures: {},
    recentNext: undefined,
    recentLoading: false,
    loadRecent: async () => {
      const { recentNext, recentLoading } = get()
      if (recentLoading || recentNext === null) return
      set({ recentLoading: true })
      try {
        const page = await window.api.liveWatch.recent(recentNext ?? null)
        set((state) => {
          const known = new Set(state.recent.map((game) => game.id))
          return {
            recent: [...state.recent, ...page.games.filter((game) => !known.has(game.id))],
            recentNext: page.next,
            recentLoading: false,
            checkedAt: Date.now()
          }
        })
        void loadPictures()
      } catch (error) {
        console.warn('[LiveGames] Could not load recent games', error)
        // Asking again would fail the same way; the rows already shown stay.
        set({ recentLoading: false, recentNext: null })
        void loadPictures()
      }
    },
    setShot: (matchId, picture) => patch(matchId, { picture }),
    start: () => {
      if (watchers++ > 0) return
      void get().refresh()
      // The newest row again, in case matches ended since the list was last shown.
      set({ recent: [], recentNext: undefined })
      void get().loadRecent()
      timer = window.setInterval(() => void get().refresh(), REFRESH_MS)
    },
    stop: () => {
      if (--watchers > 0) return
      watchers = 0
      window.clearInterval(timer)
    },
    refresh: async () => {
      if (get().status === 'idle') set({ status: 'loading' })
      void loadSaved().catch((error) =>
        console.warn('[LiveGames] Could not read the saved replays', error)
      )
      try {
        const list = await window.api.liveWatch.games()
        set((state) => {
          // Cards of matches that ended are dropped and their pictures freed.
          const cards: Record<string, LiveGameCard> = {}
          const live = new Set(list.games.map((game) => game.id))
          for (const [id, card] of Object.entries(state.cards)) {
            if (live.has(id)) cards[id] = card
            else {
              release(card.picture)
              fetchedShots.delete(id)
            }
          }
          return {
            games: list.games,
            delaySeconds: list.delaySeconds,
            status: 'ready',
            checkedAt: Date.now(),
            cards
          }
        })
        void loadNewest().catch((error) =>
          console.warn('[LiveGames] Could not load newly finished games', error)
        )
        await Promise.all(list.games.map(loadCard))
      } catch (error) {
        console.warn('[LiveGames] Could not load live matches', error)
        // The last list stays on screen; an empty one says it could not load.
        set((state) => ({ status: state.games.length > 0 ? 'ready' : 'failed' }))
      }
    }
  }
})
