import { create } from 'zustand'
import type { MatchmakingMode } from '../../../../shared/matchmaking'
import { modeFormat, type ModeFormat } from '../../../../shared/round-format'

const HIDDEN_KEY = '16competitive.mode-explainer.hidden'

interface ModeExplainerState {
  /** The match the explainer was last closed for. */
  seenMatchId: string | null
  /** The match whose help icon reopened the explainer. */
  reopenedMatchId: string | null
  previewFormat: ModeFormat | null
  showPreview: (mode: MatchmakingMode, options?: Parameters<typeof modeFormat>[1]) => void
  closePreview: () => void
  /** "Don't show again": stops the automatic popup, never the help icon. */
  hidden: boolean
  setHidden: (hidden: boolean) => void
  reopen: (matchId: string) => void
  close: (matchId: string) => void
}

export const useModeExplainerStore = create<ModeExplainerState>((set) => ({
  seenMatchId: null,
  reopenedMatchId: null,
  previewFormat: null,
  showPreview: (mode, options) => set({ previewFormat: modeFormat(mode, options) }),
  closePreview: () => set({ previewFormat: null }),
  hidden: globalThis.localStorage?.getItem(HIDDEN_KEY) === '1',
  setHidden: (hidden) => {
    if (hidden) globalThis.localStorage?.setItem(HIDDEN_KEY, '1')
    else globalThis.localStorage?.removeItem(HIDDEN_KEY)
    set({ hidden })
  },
  reopen: (reopenedMatchId) => set({ reopenedMatchId }),
  close: (seenMatchId) => set({ seenMatchId, reopenedMatchId: null })
}))
