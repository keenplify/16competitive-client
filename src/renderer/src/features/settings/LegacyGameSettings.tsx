import { Download, FolderOpen, LoaderCircle, Play, RotateCcw, SlidersHorizontal } from 'lucide-react'
import { useEffect, useState, type JSX, type ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import { InstallationSummary } from './InstallationSummary'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/TextField'
import { useTranslation } from '../i18n/i18n'
import { useLegacyGameStore } from './legacy-game.store'
import { useCs13SetupKey } from './use-cs13-setup-key'
import { useGameSettingsStore } from './game-settings.store'

export function LegacyGameSettings({
  className,
  embedded = false,
  showLaunch = true,
  header
}: {
  /** Shown at the top of the card, above the title. */
  header?: ReactNode
  className?: string
  embedded?: boolean
  showLaunch?: boolean
}): JSX.Element {
  const { t } = useTranslation()
  const profile = useLegacyGameStore((state) => state.profile)
  const status = useLegacyGameStore((state) => state.status)
  const progress = useLegacyGameStore((state) => state.progress)
  const error = useLegacyGameStore((state) => state.error)
  const launched = useLegacyGameStore((state) => state.launched)
  const platform = useGameSettingsStore((state) => state.platform)
  const setupKey = useCs13SetupKey()
  const canInstall =
    !!setupKey && !!window.api.legacyGame.install && (platform === 'win32' || platform === 'linux')
  const load = useLegacyGameStore((state) => state.load)
  const choose = useLegacyGameStore((state) => state.choose)
  const launch = useLegacyGameStore((state) => state.launch)
  const displayFix = useLegacyGameStore((state) => state.displayFix)
  useEffect(() => {
    void load()
  }, [load])
  const busy = status !== 'idle'
  const usesWine = profile.installation?.runtime === 'wine'
  const [changingFolder, setChangingFolder] = useState(false)
  const [chooseDestination, setChooseDestination] = useState(false)
  const locationOption = canInstall && (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={chooseDestination} disabled={busy}
        onChange={(event) => setChooseDestination(event.currentTarget.checked)} />
      {t('legacy.customDestination')}
    </label>
  )
  const percent = progress?.phase === 'downloading' && progress.totalBytes
    ? Math.floor(100 * progress.downloadedBytes / progress.totalBytes)
    : undefined
  const installFeedback = status === 'installing' ? (
    <div>
      <div className="flex justify-between gap-2">
        <span>{t(percent !== undefined ? 'legacy.downloadGame' : progress?.phase === 'extracting' ? 'nextInstall.extracting' : 'legacy.installing')}</span>
        {percent !== undefined && <span className="tabular-nums">{percent}%</span>}
      </div>
      <progress className="block h-2 w-full accent-sky-400" aria-label={t('legacy.installing')} value={percent} max={100} />
    </div>
  ) : error ? (
    <div>
      <p className="text-red-400">{t(`legacy.error.${error}`)}</p>
      {canInstall && error === 'wonRequired' && (
        <Button variant="secondary" disabled={busy} onClick={() => void choose('chooseWonSource', chooseDestination)}>
          {t('legacy.chooseWonSource')}
        </Button>
      )}
    </div>
  ) : null
  const statusMessage =
    installFeedback ??
    (launched ? (
      <p className="text-emerald-300">{t('legacy.launched')}</p>
    ) : usesWine ? (
      <p className="text-neutral-400">{t('legacy.wineRuntime')}</p>
    ) : null)
  if (embedded) {
    const selected = profile.installation
    const showChoices = !selected || changingFolder
    const select = async (action: 'choose' | 'install') => {
      const previous = useLegacyGameStore.getState().profile
      await choose(action, chooseDestination)
      if (previous !== useLegacyGameStore.getState().profile) setChangingFolder(false)
    }
    return (
      <section
        aria-label={t('legacy.title')}
        aria-busy={busy}
        className={twMerge('space-y-4', className)}
      >
        {selected && (
          <InstallationSummary title={t('legacy.title')} path={selected.folderPath} selected />
        )}
        {showChoices ? (
          <>
            <div className={twMerge('grid gap-3', canInstall && 'sm:grid-cols-2')}>
              {canInstall && (
                <Button variant="secondary" disabled={busy} onClick={() => void select('install')}>
                  {status === 'installing' ? (
                    <LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden />
                  ) : (
                    <Download className="mr-2 size-4" aria-hidden />
                  )}
                  {t('legacy.downloadGame')}
                </Button>
              )}
              <Button variant="secondary" disabled={busy} onClick={() => void select('choose')}>
                {status === 'choosing' ? (
                  <LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden />
                ) : (
                  <FolderOpen className="mr-2 size-4" aria-hidden />
                )}
                {t('legacy.choose')}
              </Button>
            </div>
            {canInstall && (
              <p className="text-xs leading-5 text-neutral-400">{t('legacy.installHelp')}</p>
            )}
            {locationOption}
          </>
        ) : (
          <Button
            className="w-full gap-2"
            variant="secondary"
            disabled={busy}
            onClick={() => setChangingFolder(true)}
          >
            <FolderOpen className="size-4" aria-hidden />
            {t('legacy.change')}
          </Button>
        )}
        <div className="h-24 overflow-auto text-sm">
          {installFeedback}
        </div>
      </section>
    )
  }
  return (
    <section
      aria-labelledby={embedded ? undefined : 'legacy-game-title'}
      aria-label={embedded ? t('legacy.title') : undefined}
      aria-busy={busy}
      className={twMerge(
        embedded
          ? 'rounded-none'
          : 'mt-5 rounded-none border border-white/10 bg-neutral-900/90 p-5 sm:p-7',
        className
      )}
    >
      {header}
      {!embedded && (
        <h3 id="legacy-game-title" className="text-lg font-semibold">
          {t('legacy.title')}
        </h3>
      )}
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-400">
        {t('gameSetup.legacyHelp')}
        {canInstall && <> {t('legacy.installHelp')}</>}
      </p>
      <div className="mt-5">
        <TextField
          id="legacy-game-folder"
          label={t('legacy.folder')}
          value={profile.folderPath ?? ''}
          placeholder={t('legacy.empty')}
          readOnly
          className="font-mono"
        />
      </div>
      <div className={twMerge('mt-3 grid gap-3', showLaunch && 'sm:grid-cols-2')}>
        {canInstall && (
          <Button variant="secondary" disabled={busy} onClick={() => void choose('install')}>
            {status === 'installing' ? (
              <LoaderCircle className="mr-2 size-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="mr-2 size-4 shrink-0" aria-hidden="true" />
            )}
            {t('legacy.install')}
          </Button>
        )}
        <Button variant="secondary" disabled={busy} onClick={() => void choose()}>
          {status === 'choosing' ? (
            <LoaderCircle className="mr-2 size-4 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            <FolderOpen className="mr-2 size-4 shrink-0" aria-hidden="true" />
          )}
          {t('legacy.choose')}
        </Button>
        {showLaunch && (
          <Button
            variant="ghost"
            disabled={busy || !profile.installation}
            onClick={() => void launch()}
          >
            {status === 'launching' ? (
              <LoaderCircle className="mr-2 size-4 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="mr-2 size-4 shrink-0" aria-hidden="true" />
            )}
            {t(usesWine ? 'legacy.launchWine' : 'legacy.launch')}
          </Button>
        )}
      </div>
      {platform === 'win32' && !!window.api.legacyGame.editDisplayFix && (
        <>
          <h4 className="mt-3 text-sm font-semibold">{t('legacy.displayFix.title')}</h4>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <Button
              variant="secondary"
              disabled={busy || !profile.installation}
              onClick={() => void displayFix('edit')}
            >
              <SlidersHorizontal className="mr-2 size-4 shrink-0" aria-hidden="true" />
              {t('legacy.displayFix.edit')}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => void displayFix('reset')}>
              <RotateCcw className="mr-2 size-4 shrink-0" aria-hidden="true" />
              {t('legacy.displayFix.reset')}
            </Button>
          </div>
        </>
      )}
      {/* Empty until there is something to say, so the panel carries no blank block. */}
      <div
        className={twMerge('text-sm leading-5', statusMessage && 'mt-3 max-h-24 overflow-auto')}
        role="status"
        aria-live="polite"
      >
        {statusMessage}
      </div>
    </section>
  )
}
