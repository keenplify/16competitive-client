import { toast } from 'react-toastify'
import { create } from 'zustand'
import { gameForMode } from '../../../../shared/game-version'
import type { SkinAssetSyncProgress } from '../../../../shared/game-settings'
import { useAuthStore } from '../auth/auth.store'
import { useTranslation } from '../i18n/i18n'

export const useCheckingGameFiles = create<boolean>(() => false)
export const checkingGameFiles = (): boolean => useCheckingGameFiles.getState()

function downloadNotice(): {
  update: (progress: SkinAssetSyncProgress) => void
  close: () => void
  retry: () => Promise<boolean>
  cancelled: Promise<false>
} {
  const useStatus = create<{ progress?: SkinAssetSyncProgress; failed: boolean }>(() => ({
    failed: false
  }))
  let answer: ((retry: boolean) => void) | undefined
  let cancel!: () => void
  const cancelled = new Promise<false>((resolve) => {
    cancel = () => resolve(false)
  })
  function Notice(): React.JSX.Element {
    const { progress, failed } = useStatus()
    const { t } = useTranslation()
    const count = progress?.completedFiles ?? 0
    const total = progress?.totalFiles ?? 0
    const percent = total ? Math.floor((count * 100) / total) : 0
    return (
      <div className="w-full min-w-0 text-sm" role="status">
        <strong>
          {failed
            ? 'Game files aren’t ready'
            : total
              ? t('assets.sync.downloading', { percent })
              : t('assets.sync.checking')}
        </strong>
        <progress
          aria-label="Game files"
          className="my-2 block h-2 w-full accent-emerald-400"
          max={total || 1}
          value={total ? count : undefined}
        />
        {total > 0 && (
          <div className="text-xs tabular-nums">
            {t('assets.sync.files', { completed: count, total })}
          </div>
        )}
        {failed && (
          <p className="mt-1 text-xs">
            {progress?.errorCode === 'ASSET_STORAGE_FAILED'
              ? t('match.assets.storageDenied')
              : progress?.errorCode === 'ASSET_AUTH_FAILED'
                ? t('assets.sync.authFailed')
                : 'Check your connection and make sure the Helper is running.'}
          </p>
        )}
        <div className="mt-2 flex gap-4">
          {failed && (
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => answer?.(true)}
            >
              {t('webHelper.retry')}
            </button>
          )}
          <button type="button" className="underline" onClick={cancel}>
            {t('customRoom.cancel')}
          </button>
        </div>
      </div>
    )
  }
  const id = toast(<Notice />, {
    autoClose: false,
    closeOnClick: false,
    closeButton: false,
    draggable: false,
    hideProgressBar: true,
    onClose: cancel
  })
  return {
    cancelled,
    close: () => toast.dismiss(id),
    update: (progress) => useStatus.setState({ progress }),
    retry: () =>
      new Promise<boolean>((resolve) => {
        answer = resolve
        useStatus.setState({ failed: true })
      }).then((retry) => {
        useStatus.setState({ failed: false, progress: undefined })
        return retry
      })
  }
}

// A completed check belongs to this action, installation and account only.
// Never unlock from a cached 'ready' event or a different game's background sync.
export async function waitForGameFiles(mode: string): Promise<boolean> {
  if (checkingGameFiles()) return false
  const api = window.api.gameSettings
  // Steam-only web play has no local file bridge. CS 1.3 always needs one.
  const game = gameForMode(mode)
  if (game === 'cs16' && api.canSyncAssets?.() === false) return true
  const owner = (): string | undefined => useAuthStore.getState().session?.player.id
  const player = owner()
  if (!player) return false
  useCheckingGameFiles.setState(true)
  const notice = downloadNotice()
  const unsubscribe = api.onAssetSyncProgress(notice.update)
  try {
    while (owner() === player) {
      try {
        const done = await Promise.race([
          api.syncAssets('download', game).then(() => true),
          notice.cancelled
        ])
        return done && owner() === player
      } catch {
        if (owner() !== player || !(await Promise.race([notice.retry(), notice.cancelled])))
          return false
      }
    }
    return false
  } finally {
    unsubscribe()
    notice.close()
    useCheckingGameFiles.setState(false)
  }
}
