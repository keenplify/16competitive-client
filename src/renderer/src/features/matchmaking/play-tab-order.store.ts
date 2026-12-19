import { create } from 'zustand'
import { readMatchmakingPreferences, saveMatchmakingPreferences } from './matchmaking-preferences'
import { movePlayTab, placePlayTab, resolvePlayTabOrder, type PlayTabId } from './play-tab-order'

interface PlayTabOrderState {
  playerId: string | null
  /** The player's own order; null follows the default order. */
  saved: PlayTabId[] | null
  load: (playerId: string | undefined) => void
  move: (
    tab: PlayTabId,
    direction: -1 | 1,
    visible: readonly PlayTabId[],
    fallback: readonly PlayTabId[]
  ) => void
  place: (tab: PlayTabId, target: PlayTabId, fallback: readonly PlayTabId[]) => void
  reset: () => void
}

/** The Play-screen tab order, a local preference kept per player. */
export const usePlayTabOrderStore = create<PlayTabOrderState>((set, get) => {
  const save = (previous: PlayTabId[], order: PlayTabId[]): void => {
    const { playerId } = get()
    // A move that changes nothing must not pin today's default as the player's choice.
    if (!playerId || order.every((tab, index) => previous[index] === tab)) return
    saveMatchmakingPreferences(playerId, { tabOrder: order })
    set({ saved: order })
  }
  return {
    playerId: null,
    saved: null,
    load: (playerId) => {
      if (!playerId) {
        set({ playerId: null, saved: null })
        return
      }
      if (get().playerId === playerId) return
      set({ playerId, saved: readMatchmakingPreferences(playerId).tabOrder ?? null })
    },
    move: (tab, direction, visible, fallback) => {
      const order = resolvePlayTabOrder(get().saved ?? undefined, fallback)
      save(order, movePlayTab(order, visible, tab, direction))
    },
    place: (tab, target, fallback) => {
      const order = resolvePlayTabOrder(get().saved ?? undefined, fallback)
      save(order, placePlayTab(order, tab, target))
    },
    reset: () => {
      const { playerId } = get()
      if (playerId) saveMatchmakingPreferences(playerId, { tabOrder: null })
      set({ saved: null })
    }
  }
})
