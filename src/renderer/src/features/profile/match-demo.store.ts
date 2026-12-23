import { useProfileStore } from './profile.store'
import { useMatchDetailsStore } from './match-details.store'
import { create } from 'zustand'
import { toast } from 'react-toastify'
import { translate, useLanguageStore } from '../i18n/i18n'
import { useReplayViewerStore } from '../replay-viewer/replay-viewer.store'
import { useAuthStore } from '../auth/auth.store'

interface MatchDemoState {
  preparing: string | null
  /** Opens the replay in the in-app viewer. */
  watch: (matchId: string) => Promise<void>
  /** Opens the replay in the player's own Counter-Strike. */
  openInGame: (matchId: string) => Promise<void>
}
export const useMatchDemoStore = create<MatchDemoState>((set, get) => ({
  preparing: null,
  watch: async (matchId) => {
    // Native modal dialogs otherwise sit above the full-screen viewer.
    // Follow the player whose profile the replay was opened from, or else
    // the signed-in player. Read before the profile is dismissed.
    const profiles = useProfileStore.getState()
    const viewed = profiles.selectedId
      ? profiles.entries[profiles.selectedId]?.profile?.username
      : null
    const own = useAuthStore.getState().session?.player.username
    const names = [viewed, own].filter((name): name is string => Boolean(name))
    useMatchDetailsStore.getState().close()
    useProfileStore.getState().dismiss()
    await useReplayViewerStore.getState().open(matchId, names)
  },
  openInGame: async (matchId) => {
    if (get().preparing) return
    // Native modal dialogs otherwise place global toasts behind their backdrop.
    useMatchDetailsStore.getState().close()
    useProfileStore.getState().dismiss()
    const language = useLanguageStore.getState().language
    const id = toast.loading(translate(language, 'demo.preparing'), {
      style: { borderRadius: 0 },
      closeButton: false,
      closeOnClick: false
    })
    set({ preparing: matchId })
    try {
      if (!window.api.matchHistory.watchDemo) throw new Error('Desktop launcher required')
      await window.api.matchHistory.watchDemo(matchId)
      toast.update(id, {
        render: translate(language, 'demo.opened'),
        type: 'success',
        isLoading: false,
        autoClose: 5000,
        closeButton: true
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      // The website saved the recording as a file because the game could not open it.
      if (message.includes('MATCH_DEMO_DOWNLOADED')) {
        toast.update(id, {
          render: translate(language, 'demo.downloaded'),
          type: 'info',
          isLoading: false,
          autoClose: 15000,
          closeButton: true
        })
        return
      }
      console.warn('[MatchDemo] Playback declined or failed', error)
      const key = message.includes('MATCH_DEMO_BUSY')
        ? 'demo.busy'
        : message.includes('MATCH_DEMO_UNAVAILABLE')
          ? 'demo.unavailable'
          : message.includes('MATCH_DEMO_CS13_INSTALLATION')
            ? 'legacy.error.installationRequired'
            : message.includes('MATCH_DEMO_INSTALLATION')
              ? 'demo.installation'
              : message.includes('MATCH_DEMO_ADMIN_DECLINED')
                ? 'demo.adminDeclined'
                : 'demo.error'
      toast.update(id, {
        render: translate(language, key),
        type: 'error',
        isLoading: false,
        autoClose: 10000,
        closeButton: true
      })
    } finally {
      set({ preparing: null })
    }
  }
}))
