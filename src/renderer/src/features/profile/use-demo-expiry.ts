import { useEffect, useReducer } from 'react'
import { hasMatchDemo } from '../../../../shared/match-history'
import { useTranslation } from '../i18n/i18n'
import { useAuthStore } from '../auth/auth.store'
import { useReplayViewerStore } from '../replay-viewer/replay-viewer.store'

// The expiry belongs to this recording. Retention can change between releases.
// A replay this player watched is saved on the device and stays available
// after that; then the label says so instead of giving a date.
export function useDemoExpiry(expiresAt?: string | null, matchId?: string | null): string | null {
  const { t, language } = useTranslation()
  const accountId = useAuthStore((state) => state.session?.player.id ?? null)
  const savedFor = useReplayViewerStore((state) => state.savedFor)
  const loadSaved = useReplayViewerStore((state) => state.loadSaved)
  const saved = useReplayViewerStore(
    (state) => Boolean(matchId) && state.savedMatchIds.includes(matchId!.toLowerCase())
  )
  useEffect(() => {
    if (matchId && savedFor !== accountId) void loadSaved(accountId)
  }, [matchId, savedFor, accountId, loadSaved])
  const [tick, refresh] = useReducer((value: number) => value + 1, 0)
  const expiry = expiresAt && hasMatchDemo(expiresAt) ? Date.parse(expiresAt) : null
  useEffect(() => {
    if (expiry === null) return
    const timer = setTimeout(refresh, Math.min(2147483647, Math.max(0, expiry - Date.now())))
    return () => clearTimeout(timer)
  }, [expiry, tick])
  if (expiry === null) return saved ? t('demo.savedOnDevice') : null
  const date = new Date(expiry).toLocaleString(language, {
    dateStyle: 'medium',
    timeStyle: 'short'
  })
  return t('demo.retention', { date })
}
