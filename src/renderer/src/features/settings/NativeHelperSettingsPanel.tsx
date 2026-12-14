import { useEffect, type JSX } from 'react'
import { FolderOpen, LoaderCircle } from 'lucide-react'
import { toast } from 'react-toastify'
import { twMerge } from 'tailwind-merge'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/TextField'
import { useAuthStore } from '../auth/auth.store'
import { useTranslation } from '../i18n/i18n'
import { GameVersionSwitch } from '../../components/ui/GameVersionSwitch'
import type { GameVersion } from '../../../../shared/game-version'
import { Cs13MenuFixSetting } from './Cs13MenuFixSetting'
import { useNativeHelperSettingsStore } from './native-helper-settings.store'
import { usePartnerGamePreferenceStore } from './partner-game-preference.store'
import { useSettingsGameStore } from './settings-game.store'

export function NativeHelperSettingsPanel({
  className,
  foldersOnly = false
}: {
  className?: string
  foldersOnly?: boolean
}): JSX.Element {
  const { t } = useTranslation()
  const accountId = useAuthStore((state) => state.session?.player.id ?? null)
  const { settings, status, errorCode, load, choose, save } = useNativeHelperSettingsStore()
  useEffect(() => {
    if (accountId) void load(accountId)
  }, [accountId, load])
  useEffect(() => {
    if (!accountId) return
    const refresh = (): void => {
      if (document.visibilityState === 'visible') void load(accountId)
    }
    // A match launch can select and save a game folder in the helper while
    // this Settings page remains mounted in the browser.
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [accountId, load])
  useEffect(() => {
    if (status === 'error' && errorCode === 'invalidInstallation')
      toast.error(t('webHelper.invalidFolder'))
  }, [status, errorCode, t])
  const busy = !['idle', 'error'].includes(status)
  const disabled = !settings || busy
  // One game at a time behind the same switch as the desktop launcher. A partner login limited to
  // one game shows only that game. The folders-only view (first-run setup) keeps both.
  const partnerGame = usePartnerGamePreferenceStore((state) => state.game)
  const selectedGame = useSettingsGameStore((state) => state.game)
  const selectGame = useSettingsGameStore((state) => state.select)
  const switchShown = !foldersOnly && !partnerGame
  const shownGames: readonly GameVersion[] = foldersOnly
    ? ['cs16', 'cs13']
    : [partnerGame ?? selectedGame]
  return (
    <>
      <section
        className={twMerge(
          'mt-5 w-full space-y-5 border border-white/10 bg-neutral-900/90 p-5 sm:p-7',
          className
        )}
        aria-busy={!['idle', 'error'].includes(status)}
      >
        {!foldersOnly && (
          <p className="text-sm leading-6 text-neutral-300">{t('webHelper.localSettings')}</p>
        )}
        <p className="min-h-10 text-sm text-neutral-300" role="status">
          {settings?.managedInstallations ? t('webHelper.managedInstallations') : ''}
        </p>
        {switchShown && (
          <div
            className="inline-flex h-9 items-center"
            role="group"
            aria-label={t('gameSetup.loadout')}
          >
            <GameVersionSwitch
              games={['cs16', 'cs13']}
              value={selectedGame}
              onSelect={selectGame}
            />
          </div>
        )}
        {shownGames.map((game) => (
          <div key={game} className="space-y-2">
            <h3 className="text-base font-semibold">
              Counter-Strike {game === 'cs16' ? '1.6' : '1.3'}
            </h3>
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <TextField
                id={`helper-${game}-folder`}
                label={t(game === 'cs16' ? 'webHelper.folder16' : 'legacy.folder')}
                value={
                  (game === 'cs16' ? settings?.cs16FolderPath : settings?.cs13FolderPath) ?? ''
                }
                readOnly
                className="min-w-0 font-mono"
              />
              <Button
                variant="secondary"
                className="w-full gap-2 sm:w-auto"
                disabled={busy || settings?.managedInstallations === true}
                title={
                  settings?.managedInstallations ? t('webHelper.managedInstallations') : undefined
                }
                onClick={() => void choose(game)}
              >
                {status === `choosing-${game}` ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FolderOpen className="size-4" aria-hidden="true" />
                )}
                {t(game === 'cs16' ? 'webHelper.choose16' : 'legacy.choose')}
              </Button>
            </div>
            {game === 'cs13' && !foldersOnly && settings?.platform === 'win32' && (
              <Cs13MenuFixSetting canEdit={!!settings.cs13FolderPath} />
            )}
          </div>
        ))}
        <div className="flex min-h-12 items-center justify-between gap-3" role="status">
          <p className={twMerge('text-sm text-neutral-300', status === 'error' && 'text-red-300')}>
            {t(
              status === 'error'
                ? errorCode === 'invalidInstallation'
                  ? 'webHelper.invalidFolder'
                  : 'webHelper.settingsError'
                : status === 'loading'
                  ? 'webHelper.settingsLoading'
                  : status === 'saving'
                    ? 'webHelper.settingsSaving'
                    : 'webHelper.localSettings'
            )}
          </p>
          {status === 'error' && accountId && (
            <Button variant="secondary" onClick={() => void load(accountId, true)}>
              {t('webHelper.retry')}
            </Button>
          )}
        </div>
      </section>
      {/* These apply to every game, so they sit in their own card, as in the desktop launcher. */}
      {!foldersOnly && (
        <section className="mt-5 w-full border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
          <HelperToggle
            label={t('settings.fastSwitch')}
            description={t('settings.fastSwitchDescription')}
            checked={settings?.fastSwitchEnabled ?? true}
            disabled={disabled}
            onChange={(fastSwitchEnabled) => void save({ fastSwitchEnabled })}
          />
          <HelperToggle
            className="mt-6 border-t border-white/10 pt-5"
            label={t('webHelper.enhancements')}
            description={t('settings.enhancementsDescription')}
            notice={t('settings.anticheatNotice')}
            checked={settings?.enhancementsEnabled ?? true}
            disabled={disabled}
            onChange={(enhancementsEnabled) => void save({ enhancementsEnabled })}
          />
        </section>
      )}
    </>
  )
}

function HelperToggle({
  label,
  description,
  notice,
  checked,
  disabled,
  onChange,
  className
}: {
  label: string
  description: string
  notice?: string
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
  className?: string
}): JSX.Element {
  return (
    <div className={twMerge('flex items-start justify-between gap-5', className)}>
      <div>
        <p className="text-sm font-semibold text-neutral-100">{label}</p>
        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-400">{description}</p>
        {notice && (
          <p className="mt-3 max-w-2xl text-xs leading-relaxed text-amber-300">{notice}</p>
        )}
      </div>
      <label className="relative mt-1 inline-flex shrink-0 cursor-pointer items-center">
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
        <span className="h-6 w-11 border border-white/20 bg-neutral-700 transition peer-checked:border-violet-400 peer-checked:bg-violet-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-400 peer-disabled:opacity-50 after:absolute after:top-1 after:left-1 after:size-4 after:bg-white after:transition-transform peer-checked:after:translate-x-5" />
        <span className="sr-only">{label}</span>
      </label>
    </div>
  )
}
