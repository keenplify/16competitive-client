import { useEffect } from 'react'
import { toast } from 'react-toastify'
import { useMatchmakingStore } from '../matchmaking/matchmaking.store'
import { useAuthStore } from '../auth/auth.store'
import { useTranslation } from '../i18n/i18n'
import { useClassicMode } from './classic-mode.store'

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

export function ClassicModeBanner() {
  const { t } = useTranslation()
  const enabled = useClassicMode((s) => s.enabled)
  return enabled ? (
    <aside
      role="status"
      className="mb-3 shrink-0 border-l-2 border-amber-400 bg-amber-950/90 px-4 py-2 text-sm text-amber-100"
    >
      <strong>{t('classic.on')}</strong> {t('classic.banner')}
    </aside>
  ) : null
}

export function ClassicModeSetting() {
  const { t } = useTranslation()
  const { enabled, saving, save } = useClassicMode()
  return (
    <label className="flex cursor-pointer items-center justify-between gap-5 border-t border-white/10 py-4">
      <span>
        <strong className="block text-sm text-neutral-100">{t('classic.title')}</strong>
        <span className="mt-1 block max-w-2xl text-xs leading-relaxed text-neutral-400">
          {t('classic.description')}
        </span>
      </span>
      <input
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
