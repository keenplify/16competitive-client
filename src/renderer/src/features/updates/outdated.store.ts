import { create } from 'zustand'

const POLL_MS = 10 * 60_000
/** Returning to the window checks again, but not more often than this. */
const FOCUS_MIN_MS = 2 * 60_000

interface OutdatedState {
  /** The newer release, or null while the client is current. */
  newerVersion: string | null
  updating: boolean
  checkedAt: number
  stop: (() => void) | null
  start(): void
  stopWatching(): void
  check(): Promise<void>
  update(): Promise<void>
}

export const useOutdatedStore = create<OutdatedState>((set, get) => ({
  newerVersion: null,
  updating: false,
  checkedAt: 0,
  stop: null,
  start: () => {
    if (get().stop) return
    const timer = window.setInterval(() => void get().check(), POLL_MS)
    const onFocus = (): void => {
      if (Date.now() - get().checkedAt >= FOCUS_MIN_MS) void get().check()
    }
    window.addEventListener('focus', onFocus)
    set({
      stop: () => {
        window.clearInterval(timer)
        window.removeEventListener('focus', onFocus)
      }
    })
    void get().check()
  },
  stopWatching: () => {
    get().stop?.()
    set({ stop: null })
  },
  check: async () => {
    set({ checkedAt: Date.now() })
    try {
      // A failed check keeps the last answer: a known update does not go away.
      const newerVersion = await window.api.updater.getNewerVersion()
      if (newerVersion) set({ newerVersion })
    } catch {
      // The next poll tries again.
    }
  },
  update: async () => {
    if (get().updating) return
    set({ updating: true })
    try {
      // The launcher starts its normal update; the web app reloads.
      await window.api.updater.retry()
    } finally {
      set({ updating: false })
    }
  }
}))
