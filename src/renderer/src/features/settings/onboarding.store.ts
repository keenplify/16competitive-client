import { create } from 'zustand'
import type { SetupMode } from '../../../../shared/game-settings'

type OnboardingStep =
  | 'games'
  | 'installation'
  | 'legacy'
  | 'appearance'
  | 'preferences'
  | 'email'
  | 'community'
  | 'referral'
  | 'review'

interface OnboardingState {
  /** Set by an installer from the 1.3 Competitive page: list 1.3 first and start with it chosen. */
  priorityGame: 'cs13' | null
  setPriorityGame: (game: 'cs13' | null) => void
  games: 'cs16' | 'cs13' | 'both' | null
  toggleGame: (game: 'cs16' | 'cs13' | 'both') => void
  wantsCs13: boolean | null
  setWantsCs13: (value: boolean) => void
  step: OnboardingStep
  mode: SetupMode
  completionPhase: 'idle' | 'finishing' | 'success' | 'done'
  setStep: (step: OnboardingStep) => void
  setMode: (mode: SetupMode) => void
  beginFinish: () => void
  finishFailed: () => void
  finishSucceeded: () => void
  reset: () => void
}

export const useOnboardingStore = create<OnboardingState>((set) => ({
  priorityGame: null,
  // Preselect only while the player has not chosen yet.
  setPriorityGame: (priorityGame) =>
    set(({ games, step }) =>
      priorityGame && games === null && step === 'games'
        ? { priorityGame, games: priorityGame, wantsCs13: true }
        : { priorityGame }
    ),
  games: null,
  toggleGame: (game) => set(({ games }) => {
    let cs16 = games === 'cs16' || games === 'both'
    let cs13 = games === 'cs13' || games === 'both'
    if (game === 'both') {
      cs16 = cs13 = games !== 'both'
    } else if (game === 'cs16') {
      cs16 = !cs16
    } else {
      cs13 = !cs13
    }
    return {
      games: cs16 && cs13 ? 'both' : cs16 ? 'cs16' : cs13 ? 'cs13' : null,
      wantsCs13: cs16 || cs13 ? cs13 : null
    }
  }),
  wantsCs13: null,
  setWantsCs13: (value) => set({ wantsCs13: value }),
  step: 'games',
  mode: 'recommended',
  completionPhase: 'idle',
  setStep: (step) => set({ step }),
  setMode: (mode) => set({ mode }),
  beginFinish: () => set({ completionPhase: 'finishing' }),
  finishFailed: () => set({ completionPhase: 'idle' }),
  finishSucceeded: () => {
    set({ completionPhase: 'success' })
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(() => set({ completionPhase: 'done' }), reduceMotion ? 150 : 950)
  },
  reset: () =>
    set(({ priorityGame }) => ({
      games: priorityGame,
      wantsCs13: priorityGame ? true : null,
      step: 'games',
      mode: 'recommended',
      completionPhase: 'idle'
    }))
}))
