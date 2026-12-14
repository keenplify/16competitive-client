import { toast } from 'react-toastify'
import { translate, useLanguageStore } from '../i18n/i18n'
import { create } from 'zustand'
import type { NextClientInstallProgress } from '../../../../shared/game-settings'
import type { LegacyGameError, LegacyGameProfile } from '../../../../shared/legacy-game'

interface LegacyGameState {
  profile: LegacyGameProfile
  status: 'loading' | 'idle' | 'choosing' | 'installing' | 'launching' | 'displayFix'
  error: LegacyGameError | null
  launched: boolean
  progress: NextClientInstallProgress | null
  load: () => Promise<void>
  choose: (action?: 'choose' | 'install' | 'chooseWonSource', chooseDestination?: boolean) => Promise<void>
  launch: () => Promise<void>
  /** Windows: open the CS 1.3 menu fix profile for editing, or put the launcher's profile back. */
  displayFix: (action: 'edit' | 'reset') => Promise<void>
}

export const useLegacyGameStore = create<LegacyGameState>((set, get) => ({
  profile: { folderPath: null, installation: null },
  status: 'loading',
  error: null,
  launched: false,
  progress: null,
  load: async () => {
    if (['choosing', 'launching', 'installing'].includes(get().status)) return
    set({ status: 'loading', error: null, launched: false })
    try {
      const result = await window.api.legacyGame.get()
      if (result.ok)
        set({
          profile: result.value,
          error:
            result.value.folderPath && !result.value.installation ? 'invalidInstallation' : null
        })
      else set({ error: result.error })
    } catch {
      set({ error: 'settingsFailed' })
    } finally {
      set({ status: 'idle' })
    }
  },
  choose: async (action = 'choose', chooseDestination = false) => {
    if (get().status !== 'idle') return
    const language = useLanguageStore.getState().language
    const installing = action !== 'choose'
    const id = toast.loading(translate(language, installing ? 'legacy.installing' : 'legacy.choosing'))
    const previousError = get().error
    set({ status: installing ? 'installing' : 'choosing', progress: null, error: null, launched: false })
    let unsubscribe: (() => void) | undefined
    try {
      if (installing) unsubscribe = window.api.legacyGame.onInstallProgress?.((progress) => set({ progress }))
      const result = installing
        ? await window.api.legacyGame.install?.(action === 'chooseWonSource', chooseDestination)
        : await window.api.legacyGame.choose()
      if (!result) throw new Error('CS13_INSTALL_UNAVAILABLE')
      if (result.ok) {
        if (result.value) set({ profile: result.value })
        else set({ error: previousError })
        toast.update(id, {
          render: translate(language, result.value ? 'gameSetup.done' : 'gameSetup.cancelled'),
          type: result.value ? 'success' : 'info',
          isLoading: false,
          autoClose: 4000
        })
      } else {
        set({ error: result.error })
        toast.update(id, {
          render: translate(language, `legacy.error.${result.error}`),
          type: 'error',
          isLoading: false,
          autoClose: 5000
        })
      }
    } catch {
      set({ error: 'settingsFailed' })
      toast.update(id, {
        render: translate(language, 'legacy.error.settingsFailed'),
        type: 'error',
        isLoading: false,
        autoClose: 5000
      })
    } finally {
      unsubscribe?.()
      set({ progress: null, status: 'idle' })
    }
  },
  launch: async () => {
    if (get().status !== 'idle') return
    set({ status: 'launching', error: null, launched: false })
    try {
      const result = await window.api.legacyGame.launch()
      if (result.ok) set({ launched: true })
      else {
        set({ error: result.error })
        if (result.error === 'invalidInstallation' || result.error === 'installationRequired')
          set({ profile: { ...get().profile, installation: null } })
      }
    } catch {
      set({ error: 'launchFailed' })
    } finally {
      set({ status: 'idle' })
    }
  },
  displayFix: async (action) => {
    // 'loading' is allowed: on the web nothing loads a desktop installation profile, so the store
    // never leaves it, and the menu fix does not depend on that profile there.
    const previous = get().status
    if (previous !== 'idle' && previous !== 'loading') return
    const language = useLanguageStore.getState().language
    const id = toast.loading(
      translate(language, action === 'edit' ? 'legacy.displayFix.opening' : 'legacy.displayFix.resetting')
    )
    set({ status: 'displayFix' })
    try {
      const result =
        action === 'edit'
          ? await window.api.legacyGame.editDisplayFix?.()
          : await window.api.legacyGame.resetDisplayFix?.()
      const error = result ? (result.ok ? null : result.error) : 'displayFixFailed'
      toast.update(id, {
        render: translate(
          language,
          error
            ? `legacy.error.${error}`
            : action === 'edit'
              ? 'legacy.displayFix.opened'
              : 'legacy.displayFix.resetDone'
        ),
        type: error ? 'error' : 'success',
        isLoading: false,
        autoClose: error || action === 'edit' ? 9000 : 4000
      })
    } catch {
      toast.update(id, {
        render: translate(language, 'legacy.error.displayFixFailed'),
        type: 'error',
        isLoading: false,
        autoClose: 5000
      })
    } finally {
      set({ status: previous })
    }
  }
}))
