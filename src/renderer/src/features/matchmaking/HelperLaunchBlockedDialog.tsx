import { useRef, type JSX } from 'react'
import { toast, type Id } from 'react-toastify'
import { Button } from '../../components/ui/Button'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { isWebRuntime } from '../../web-runtime'
import { useTranslation } from '../i18n/i18n'
import { useEffectiveLauncherTheme } from '../settings/use-effective-launcher-theme'
import { useHelperLaunchBlockedStore } from './helper-launch-blocked.store'
import { useMatchmakingStore } from './matchmaking.store'

/**
 * Shown when a web game start was not picked up by the Web Helper. The retry is a real
 * click, so the browser shows its "Open the Web Helper?" prompt again.
 */
export function HelperLaunchBlockedDialog(): JSX.Element | null {
  const { t } = useTranslation()
  const theme = useEffectiveLauncherTheme()
  const matchId = useHelperLaunchBlockedStore((state) => state.matchId)
  const clear = useHelperLaunchBlockedStore((state) => state.clear)
  const pending = useRef<Id | null>(null)
  if (!isWebRuntime()) return null
  const retry = (): void => {
    if (!matchId || pending.current !== null) return
    const matchmaking = useMatchmakingStore.getState()
    if (matchmaking.match?.matchId === matchId) {
      // The match screen's own relaunch already shows its progress and errors.
      clear(matchId)
      void matchmaking.reconnectGame()
      return
    }
    const id = toast.loading(t('webHelper.launchBlockedOpening'))
    pending.current = id
    clear(matchId)
    window.api.matchmaking
      .reconnectGame(matchId)
      .then(() =>
        toast.update(id, {
          render: t('webHelper.launchBlockedOpened'),
          type: 'success',
          isLoading: false,
          autoClose: 3_500
        })
      )
      .catch((error: unknown) => {
        console.warn('[WebHelper] relaunch after a blocked helper link failed', error)
        toast.update(id, {
          render: t('webHelper.launchBlockedFailed'),
          type: 'error',
          isLoading: false,
          autoClose: 6_000,
          closeButton: true
        })
      })
      .finally(() => {
        pending.current = null
      })
  }
  return (
    <ModalDialog
      open={matchId !== null}
      onClose={() => clear()}
      label={t('webHelper.launchBlockedTitle')}
      role="alertdialog"
      className="max-w-md"
    >
      <div className="space-y-4 p-6 text-white sm:p-8">
        <h2 className="text-xl font-semibold">{t('webHelper.launchBlockedTitle')}</h2>
        <p className="text-sm leading-6 text-neutral-300">{t('webHelper.launchBlockedBody')}</p>
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" className="min-w-36" onClick={retry}>
            {t('webHelper.launchBlockedRetry')}
          </Button>
          {theme !== 'vgui2' && (
            <Button variant="secondary" className="min-w-28" onClick={() => clear()}>
              {t('webHelper.launchBlockedClose')}
            </Button>
          )}
        </div>
      </div>
    </ModalDialog>
  )
}
