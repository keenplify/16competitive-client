import { useEffect, useReducer } from 'react'
import { hasMatchDemo } from '../../../../shared/match-history'
import { useTranslation } from '../i18n/i18n'

// The expiry belongs to this recording. Retention can change between releases.
export function useDemoExpiry(expiresAt?: string | null): string | null {
  const { t, language } = useTranslation()
  const [tick, refresh] = useReducer((value: number) => value + 1, 0)
  const expiry = expiresAt && hasMatchDemo(expiresAt) ? Date.parse(expiresAt) : null
  useEffect(() => {
    if (expiry === null) return
    const timer = setTimeout(refresh, Math.min(2147483647, Math.max(0, expiry - Date.now())))
    return () => clearTimeout(timer)
  }, [expiry, tick])
  if (expiry === null) return null
  const date = new Date(expiry).toLocaleString(language, {
    dateStyle: 'medium',
    timeStyle: 'short'
  })
  return t('demo.retention', { date })
}
