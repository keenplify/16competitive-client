import { create } from 'zustand'
import type { GameVersion } from '../../../../shared/game-version'
import { useLoadoutGameStore } from '../skins/loadout-game.store'

/**
 * Which game's installation settings the Settings page shows when both are offered. It follows the
 * game switch used on Assets & downloads and the loadout pages, and moves that one with it. It is
 * a store of its own because Settings must be able to show a game that is not installed yet, which
 * the loadout switch never offers.
 */
export const useSettingsGameStore = create<{
  game: GameVersion
  select: (game: GameVersion) => void
}>((set) => ({
  game: useLoadoutGameStore.getState().game,
  select: (game) => {
    set({ game })
    useLoadoutGameStore.getState().select(game)
  }
}))

useLoadoutGameStore.subscribe((state, previous) => {
  if (state.game !== previous.game) useSettingsGameStore.setState({ game: state.game })
})
