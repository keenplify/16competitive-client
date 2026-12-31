import { Settings } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { toast } from 'react-toastify'
import { Button } from '../../components/ui/Button'
import { useMatchmakingStore } from '../matchmaking/matchmaking.store'
import { useAuthStore } from '../auth/auth.store'
import { useTranslation } from '../i18n/i18n'
import { useNavigationStore } from '../navigation/navigation.store'
import { useProfileStore } from '../profile/profile.store'
import { useClassicMode } from './classic-mode.store'
import { usePartnerGamePreferenceStore } from './partner-game-preference.store'
import { useSettingsGameStore } from './settings-game.store'

export function ClassicModeSync() {
  const match = useMatchmakingStore((s) => s.match?.matchId)
  const player = useAuthStore((s) => s.session?.player.id)
  useEffect(() => {
    const { reset } = useClassicMode.getState()
    reset()
  }, [player])
  useEffect(() => {
    const { refresh } = useClassicMode.getState()
    if (!player) return
    const sync = () => void refresh()
    sync()
    window.addEventListener('focus', sync)
    const timer = match
      ? window.setInterval(() => {
          if (document.visibilityState === 'visible') sync()
        }, 15000)
      : undefined
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', sync)
    }
  }, [player, match])
  return null
}

const openClassicModeSettings = (): void => {
  // The switch is only listed under CS 1.6. Show that game without changing the loadout's game.
  useSettingsGameStore.setState({ game: 'cs16' })
  // The banner can also be inside the profile popup, which would cover Settings.
  useProfileStore.getState().dismiss()
  useNavigationStore.getState().openClassicModeSettings()
}

export function ClassicModeBanner() {
  const { t } = useTranslation()
  const enabled = useClassicMode((s) => s.enabled)
  // An account limited to CS 1.3 has no Classic Mode switch in Settings.
  const hasSetting = usePartnerGamePreferenceStore((s) => s.game !== 'cs13')
  return enabled ? (
    <aside className="mb-3 flex shrink-0 flex-wrap items-center mobile:hidden! justify-between gap-x-4 gap-y-2 border-l-2 border-amber-400 bg-amber-950/90 px-4 py-2 text-sm text-amber-100">
      <p role="status" className="min-w-0 flex-1 basis-64">
        <strong>{t('classic.on')}</strong> {t('classic.banner')}
      </p>
      {hasSetting && (
        <Button
          variant="secondary"
          className="h-8 shrink-0 gap-2 px-3 text-xs"
          onClick={openClassicModeSettings}
        >
          <Settings className="size-4" aria-hidden="true" />
          {t('classic.openSettings')}
        </Button>
      )}
    </aside>
  ) : null
}

export function ClassicModeSetting() {
  const { t } = useTranslation()
  const { enabled, saving, save } = useClassicMode()
  const input = useRef<HTMLInputElement>(null)
  const targeted = useNavigationStore((s) => s.settingsTarget === 'classic')
  useEffect(() => {
    if (!targeted) return
    input.current?.scrollIntoView({ behavior: 'instant', block: 'center' })
    input.current?.focus({ preventScroll: true })
    useNavigationStore.getState().clearSettingsTarget()
  }, [targeted])
  return (
    <label className="mt-5 flex cursor-pointer items-center justify-between gap-5 border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
      <span>
        <strong className="block text-lg font-semibold text-neutral-100">
          {t('classic.title')}
        </strong>
        <span className="mt-1 block max-w-2xl text-sm leading-relaxed text-neutral-400">
          {t('classic.description')}
        </span>
      </span>
      <input
        ref={input}
        type="checkbox"
        className="size-5 shrink-0 rounded-none accent-violet-500"
        checked={enabled}
        disabled={saving}
        onChange={(event) => {
          const next = event.currentTarget.checked
          void toast
            .promise(save(next), {
              pending: t('classic.saving'),
              success: t(next ? 'classic.on' : 'classic.off'),
              error: t('classic.error')
            })
            .catch(() => undefined)
        }}
      />
    </label>
  )
}
