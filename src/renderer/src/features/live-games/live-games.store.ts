import { create } from 'zustand'
import type { LiveGame } from '../../../../shared/live-watch'

/** How often the list of live matches is asked for while someone looks at it. */
const REFRESH_MS = 30_000
/** Pictures kept from matches watched on this device, newest last. */
const MAX_SHOTS = 12

interface LiveGamesState {
  games: LiveGame[]
  /** How far behind every viewer is, in seconds. */
  delaySeconds: number
  status: 'idle' | 'loading' | 'ready' | 'failed'
  /** When the list was last received, for how long each match has been going. */
  checkedAt: number
  /**
   * The last picture this device drew of a match it watched, by match. The
   * service draws nothing itself, so other matches show their map.
   */
  shots: Record<string, string>
  setShot: (matchId: string, picture: string) => void
  /** Keeps the list fresh while a view shows it; every start needs its stop. */
  start: () => void
  stop: () => void
  refresh: () => Promise<void>
}

let watchers = 0
let timer = 0

export const useLiveGamesStore = create<LiveGamesState>((set, get) => ({
  games: [],
  delaySeconds: 300,
  status: 'idle',
  checkedAt: 0,
  shots: {},
  setShot: (matchId, picture) =>
    set((state) => {
      const shots = { ...state.shots }
      delete shots[matchId]
      shots[matchId] = picture
      for (const id of Object.keys(shots).slice(0, -MAX_SHOTS)) delete shots[id]
      return { shots }
    }),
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
      set({
        games: list.games,
        delaySeconds: list.delaySeconds,
        status: 'ready',
        checkedAt: Date.now()
      })
    } catch (error) {
      console.warn('[LiveGames] Could not load live matches', error)
      // The last list stays on screen; an empty one says it could not load.
      set((state) => ({ status: state.games.length > 0 ? 'ready' : 'failed' }))
    }
  }
}))
