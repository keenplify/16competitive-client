import { create } from 'zustand'

/**
 * A web game start that the Web Helper never picked up. Browsers ask before opening the
 * helper's link and can block it silently, for example when the page opens it without a
 * click. The dialog offers a click-driven retry.
 */
type HelperLaunchBlockedState = {
  matchId: string | null
  show: (matchId: string) => void
  clear: (matchId?: string) => void
}

export const useHelperLaunchBlockedStore = create<HelperLaunchBlockedState>((set, get) => ({
  matchId: null,
  show: (matchId) => set({ matchId }),
  clear: (matchId) => {
    if (matchId === undefined || get().matchId === matchId) set({ matchId: null })
  }
}))
