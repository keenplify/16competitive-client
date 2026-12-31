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

/** A transfer that stops reporting must not hold the join buttons forever. */
const STALLED_DOWNLOAD_MS = 60_000

/**
 * A finished download hides itself. The toast pauses this countdown while the window is
 * unfocused, so a player who was away still sees it when they come back.
 */
const COMPLETE_VISIBLE_MS = 4_000

/** Highlights the toast of files that are really downloading; a cache check does not count. */
export function highlightActiveDownload(): boolean {
  if (!checkingGameFiles() && !current?.isDownloading()) return false
  highlightDownload()
  return true
}

export function showResourceProgress(
  progress: SkinAssetSyncProgress,
  retryLaunch?: () => void
): void {
  if (checkingGameFiles()) return
  if (progress.status === 'syncing' || progress.status === 'error') {
    if (current?.isComplete() && progress.status === 'syncing' && !hasTransfer(progress)) return
    current ??= downloadNotice()
    current.update(progress, retryLaunch)
  } else if (progress.status === 'ready') {
    if (current && !current.isComplete() && !current.complete(progress)) current.close()
  } else if (!current?.isComplete()) {
    current?.close()
  }
}

function hasTransfer(progress: SkinAssetSyncProgress): boolean {
  return progress.downloaded ?? Boolean(progress.currentFile)
}

function downloadNotice(): {
  update: (progress: SkinAssetSyncProgress, retryLaunch?: () => void) => void
  beginCheck: () => void
  complete: (progress?: SkinAssetSyncProgress) => boolean
  isComplete: () => boolean
  isDownloading: () => boolean
  close: () => void
  retry: () => Promise<boolean>
  cancelled: Promise<false>
} {
  const useStatus = create<{
    progress?: SkinAssetSyncProgress
    complete?: boolean
    failed: boolean
    retryLaunch?: () => void
  }>(() => ({
    failed: false
  }))
  let answer: ((retry: boolean) => void) | undefined
  let sawTransfer = false
  let updatedAt = 0
  let cancel!: () => void
  const cancelled = new Promise<false>((resolve) => {
    cancel = () => resolve(false)
  })
  function Notice(): React.JSX.Element {
    const { progress, failed, retryLaunch, complete } = useStatus()
    const blocking = useCheckingGameFiles()
    const { t } = useTranslation()
    const count = progress?.completedFiles ?? 0
    const total = progress?.totalFiles ?? 0
    const percent = total ? Math.floor((count * 100) / total) : 0
    const closeButton = (
      <button
        type="button"
        aria-label="Dismiss notification"
        className="absolute top-0 right-0 flex size-7 cursor-pointer items-center justify-center text-xl leading-none text-neutral-300 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300"
        onClick={() => notice.close()}
      >
        ×
      </button>
    )
    if (complete) {
      return (
        <div
          id="game-file-progress"
          className="relative w-full min-w-0 border-l-2 border-emerald-300 py-1 pr-8 pl-3 text-sm"
          role="status"
        >
          {closeButton}
          <strong className="text-emerald-300">Download complete</strong>
          <progress
            aria-label="Game files"
            className="my-2 block h-1.5 w-full appearance-none accent-emerald-300 [&::-webkit-progress-value]:bg-emerald-300"
            max={total || 1}
            value={total || 1}
          />
          {total > 0 && (
            <div className="text-xs tabular-nums">
              {t('assets.sync.files', { completed: total, total })}
            </div>
          )}
          <p className="mt-1 text-xs">
            {progress?.matchId
              ? 'Match files are ready.'
              : 'You can queue, create a room or join one now.'}
          </p>
          <button type="button" className="mt-2 text-xs underline" onClick={() => notice.close()}>
            Dismiss
          </button>
        </div>
      )
    }
    return (
      <div
        id="game-file-progress"
        className={`relative w-full min-w-0 overflow-hidden border-l-2 border-cyan-300 py-1 pl-3 text-sm ${failed && !blocking ? 'pr-8' : 'pr-3'}`}
        role="status"
      >
        {failed && !blocking && closeButton}
        <strong>
          {failed
            ? 'Game files aren’t ready'
            : total && progress && hasTransfer(progress)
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
            className="mt-1 w-0 min-w-full truncate font-mono text-[11px] text-neutral-400"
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
        {failed && (
          <div className="mt-2 flex gap-4">
            {(blocking || retryLaunch) && (
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => (blocking ? answer?.(true) : retryLaunch?.())}
              >
                {t('webHelper.retry')}
              </button>
            )}
            {!blocking && (
              <button type="button" className="underline" onClick={() => current?.close()}>
                Dismiss
              </button>
            )}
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
  // No delay: a delayed update could bring back a toast closed in the meantime.
  const setAutoClose = (autoClose: number | false): void =>
    toast.update(id, { autoClose, delay: 0 })
  const notice = {
    cancelled,
    close: () => {
      if (current !== notice) return
      current = undefined
      toast.dismiss(id)
    },
    isComplete: () => useStatus.getState().complete === true,
    isDownloading: () => {
      const { progress, complete } = useStatus.getState()
      return (
        sawTransfer &&
        !complete &&
        progress?.status === 'syncing' &&
        Date.now() - updatedAt < STALLED_DOWNLOAD_MS
      )
    },
    complete: (progress?: SkinAssetSyncProgress) => {
      const previous = useStatus.getState().progress
      if (!(progress?.downloaded ?? sawTransfer)) return false
      useStatus.setState({
        complete: true,
        failed: false,
        progress: progress?.totalFiles ? progress : previous,
        retryLaunch: undefined
      })
      setAutoClose(COMPLETE_VISIBLE_MS)
      return true
    },
    beginCheck: () => {
      if (useStatus.getState().complete) setAutoClose(false)
      if (useStatus.getState().failed || useStatus.getState().complete) {
        sawTransfer = false
        useStatus.setState({
          progress: undefined,
          complete: false,
          failed: false,
          retryLaunch: undefined
        })
      }
    },
    update: (progress: SkinAssetSyncProgress, retryLaunch?: () => void) => {
      sawTransfer ||= hasTransfer(progress)
      updatedAt = Date.now()
      if (useStatus.getState().complete) setAutoClose(false)
      useStatus.setState({
        progress,
        complete: false,
        retryLaunch,
        failed: !checkingGameFiles() && progress.status === 'error'
      })
    },
    retry: () =>
      new Promise<boolean>((resolve) => {
        answer = resolve
        useStatus.setState({ failed: true })
      }).then((retry) => {
        sawTransfer = false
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
  // A transfer needs a fresh click. Verifying cached files can continue the original action.
  let keepNotice = false
  useCheckingGameFiles.setState(true)
  const notice = (current ??= downloadNotice())
  notice.beginCheck()
  const unsubscribe = api.onAssetSyncProgress((progress) => notice.update(progress))
  try {
    while (owner() === player) {
      try {
        const done = await Promise.race([
          api.syncAssets('download', game).then(() => true),
          notice.cancelled
        ])
        if (!done || owner() !== player) return false
        keepNotice = notice.complete()
        return !keepNotice
      } catch {
        if (owner() !== player || !(await Promise.race([notice.retry(), notice.cancelled])))
          return false
      }
    }
    return false
  } finally {
    unsubscribe()
    if (!keepNotice) notice.close()
    useCheckingGameFiles.setState(false)
  }
}
