import { toast } from 'react-toastify'
import { create } from 'zustand'
import { gameForMode } from '../../../../shared/game-version'
import type { SkinAssetSyncProgress } from '../../../../shared/game-settings'
import { useAuthStore } from '../auth/auth.store'
import { useTranslation } from '../i18n/i18n'

export const useCheckingGameFiles = create<boolean>(() => false)
export const checkingGameFiles = (): boolean => useCheckingGameFiles.getState()

let current: ReturnType<typeof downloadNotice> | undefined

// Reuse the live toast, including when a background download becomes a join check.
export function highlightDownload(): void {
  if (typeof document === 'undefined') return
  const panel = document.getElementById('game-file-progress')
  if (!panel || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  panel.getAnimations().forEach((animation) => animation.cancel())
  panel.animate(
    [{ backgroundColor: 'rgba(103,232,249,.24)' }, { backgroundColor: 'transparent' }],
    { duration: 550 }
  )
}

export function showResourceProgress(
  progress: SkinAssetSyncProgress,
  retryLaunch?: () => void
): void {
  if (checkingGameFiles()) return
  if (progress.status === 'syncing' || progress.status === 'error') {
    current ??= downloadNotice()
    current.update(progress, retryLaunch)
  } else {
    current?.close()
  }
}

function downloadNotice(): {
  update: (progress: SkinAssetSyncProgress, retryLaunch?: () => void) => void
  beginCheck: () => void
  close: () => void
  retry: () => Promise<boolean>
  cancelled: Promise<false>
} {
  const useStatus = create<{
    progress?: SkinAssetSyncProgress
    failed: boolean
    retryLaunch?: () => void
  }>(() => ({
    failed: false
  }))
  let answer: ((retry: boolean) => void) | undefined
  let cancel!: () => void
  const cancelled = new Promise<false>((resolve) => {
    cancel = () => resolve(false)
  })
  function Notice(): React.JSX.Element {
    const { progress, failed, retryLaunch } = useStatus()
    const blocking = useCheckingGameFiles()
    const { t } = useTranslation()
    const count = progress?.completedFiles ?? 0
    const total = progress?.totalFiles ?? 0
    const percent = total ? Math.floor((count * 100) / total) : 0
    return (
      <div
        id="game-file-progress"
        className="w-full min-w-0 border-l-2 border-cyan-300 px-3 py-1 text-sm"
        role="status"
      >
        <strong>
          {failed
            ? 'Game files aren’t ready'
            : total
              ? t('assets.sync.downloading', { percent })
              : t('assets.sync.checking')}
        </strong>
        <progress
          aria-label="Game files"
          className="my-2 block h-1.5 w-full appearance-none accent-cyan-300 [&::-webkit-progress-bar]:bg-neutral-700 [&::-webkit-progress-value]:bg-cyan-300 [&::-webkit-progress-value]:transition-[width]"
          max={total || 1}
          value={total ? count : undefined}
        />
        {total > 0 && (
          <div className="text-xs tabular-nums">
            {t('assets.sync.files', { completed: count, total })}
          </div>
        )}
        {progress?.currentFile && (
          <p
            className="mt-1 truncate font-mono text-[11px] text-neutral-400"
            title={progress.currentFile}
          >
            {progress.currentFile}
          </p>
        )}
        {failed && (
          <p className="mt-1 text-xs">
            {progress?.errorCode === 'ASSET_STORAGE_FAILED'
              ? t('match.assets.storageDenied')
              : progress?.errorCode === 'ASSET_AUTH_FAILED'
                ? t('assets.sync.authFailed')
                : progress?.errorCode === 'ASSET_NETWORK_FAILED'
                  ? t('assets.sync.networkFailed')
                  : (progress?.message ?? t('assets.sync.serviceFailed'))}
          </p>
        )}
        {(blocking || failed) && (
          <div className="mt-2 flex gap-4">
            {failed && (blocking || retryLaunch) && (
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => (blocking ? answer?.(true) : retryLaunch?.())}
              >
                {t('webHelper.retry')}
              </button>
            )}
            <button
              type="button"
              className="underline"
              onClick={() => (blocking ? cancel() : current?.close())}
            >
              {blocking ? t('customRoom.cancel') : 'Dismiss'}
            </button>
          </div>
        )}
      </div>
    )
  }
  const id = toast(<Notice />, {
    autoClose: false,
    closeOnClick: false,
    closeButton: false,
    draggable: false,
    hideProgressBar: true,
    onClose: () => {
      if (current === notice) current = undefined
      cancel()
    }
  })
  const notice = {
    cancelled,
    close: () => {
      if (current !== notice) return
      current = undefined
      toast.dismiss(id)
    },
    beginCheck: () => {
      if (useStatus.getState().failed)
        useStatus.setState({ progress: undefined, failed: false, retryLaunch: undefined })
    },
    update: (progress: SkinAssetSyncProgress, retryLaunch?: () => void) =>
      useStatus.setState({
        progress,
        retryLaunch,
        failed: !checkingGameFiles() && progress.status === 'error'
      }),
    retry: () =>
      new Promise<boolean>((resolve) => {
        answer = resolve
        useStatus.setState({ failed: true })
      }).then((retry) => {
        useStatus.setState({ failed: false, progress: undefined })
        return retry
      })
  }
  return notice
}

// A completed check belongs to this action, installation and account only.
// Never unlock from a cached 'ready' event or a different game's background sync.
export async function waitForGameFiles(mode: string): Promise<boolean> {
  if (checkingGameFiles()) {
    highlightDownload()
    return false
  }
  const api = window.api.gameSettings
  // Steam-only web play has no local file bridge. CS 1.3 always needs one.
  const game = gameForMode(mode)
  if (game === 'cs16' && api.canSyncAssets?.() === false) return true
  const owner = (): string | undefined => useAuthStore.getState().session?.player.id
  const player = owner()
  if (!player) return false
  useCheckingGameFiles.setState(true)
  const notice = (current ??= downloadNotice())
  notice.beginCheck()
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
