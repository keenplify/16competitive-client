import { Download } from 'lucide-react'
import { useEffect, type JSX } from 'react'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { Button } from '../../components/ui/Button'
import { useTranslation } from '../i18n/i18n'
import { useAssetDownloadGate } from './asset-download-gate'

/** Tracks asset downloads and asks the player to wait when one blocks starting a game. */
export function AssetDownloadWait(): JSX.Element | null {
  const { t } = useTranslation()
  const progress = useAssetDownloadGate((state) => state.progress)
  const waiting = useAssetDownloadGate((state) => state.waiting)
  const dismiss = useAssetDownloadGate((state) => state.dismiss)

  useEffect(() => {
    const { setProgress } = useAssetDownloadGate.getState()
    const unsubscribeSettings = window.api.gameSettings.onAssetSyncProgress(setProgress)
    const unsubscribeMatchmaking = window.api.matchmaking.onEvent((event) => {
      if (event.type === 'skin_assets_sync_progress') setProgress(event)
    })
    void window.api.gameSettings
      .getAssetSyncStatus()
      .then(setProgress)
      .catch(() => undefined)
    return () => {
      unsubscribeSettings()
      unsubscribeMatchmaking()
    }
  }, [])

  if (!waiting || !progress) return null
  const percent =
    progress.totalFiles > 0 ? Math.round((progress.completedFiles / progress.totalFiles) * 100) : 0
  return (
    <ModalDialog
      open
      onClose={dismiss}
      vguiTitlebar={false}
      role="alertdialog"
      labelledBy="asset-wait-title"
      describedBy="asset-wait-description"
      className="max-w-md border-cyan-300/30 bg-neutral-900 p-6"
    >
      <Download className="size-8 text-cyan-200" aria-hidden="true" />
      <h2 id="asset-wait-title" className="mt-4 text-2xl font-semibold text-white">
        {t('assets.wait.title')}
      </h2>
      <p id="asset-wait-description" className="mt-3 text-sm leading-6 text-neutral-300">
        {t('assets.wait.description')}
      </p>
      <div className="mt-5" role="status" aria-live="polite">
        <div className="flex items-center justify-between gap-2 text-xs text-cyan-100">
          <span>
            {progress.totalFiles > 0
              ? t('assets.sync.downloading', { percent })
              : t('assets.sync.checking')}
          </span>
          {progress.totalFiles > 0 && (
            <span className="shrink-0 tabular-nums">
              {t('assets.sync.files', {
                completed: progress.completedFiles,
                total: progress.totalFiles
              })}
            </span>
          )}
        </div>
        <div className="mt-2 h-1.5 bg-neutral-700">
          <div
            className="h-full bg-cyan-300 transition-[width] duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
      <Button className="mt-6 w-full" onClick={dismiss}>
        {t('assets.wait.close')}
      </Button>
    </ModalDialog>
  )
}
