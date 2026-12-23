import { create } from 'zustand'
import type { LiveGame, LiveGameStatus } from '../../../../shared/live-watch'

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
const release = (picture: string | null | undefined): void => {
  if (picture?.startsWith('blob:')) URL.revokeObjectURL(picture)
}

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
  return {
    games: [],
    delaySeconds: 300,
    status: 'idle',
    checkedAt: 0,
    cards: {},
    setShot: (matchId, picture) => patch(matchId, { picture }),
    start: () => {
      if (watchers++ > 0) return
      void get().refresh()
      timer = window.setInterval(() => void get().refresh(), REFRESH_MS)
    },
    stop: () => {
      if (--watchers > 0) return
      watchers = 0
      window.clearInterval(timer)
    },
    refresh: async () => {
      if (get().status === 'idle') set({ status: 'loading' })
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
        await Promise.all(list.games.map(loadCard))
      } catch (error) {
        console.warn('[LiveGames] Could not load live matches', error)
        // The last list stays on screen; an empty one says it could not load.
        set((state) => ({ status: state.games.length > 0 ? 'ready' : 'failed' }))
      }
    }
  }
})
