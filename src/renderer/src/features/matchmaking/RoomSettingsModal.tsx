import { verifyInstalledNativeHelper } from './native-helper-action'
import { isWebRuntime } from '../../web-runtime'
import { useWebHelperPromptStore } from './web-helper-prompt.store'
import { gameForMode } from '../../../../shared/game-version'
import { usePartnerGamePreferenceStore } from '../settings/partner-game-preference.store'
import {
  backendMode,
  customModeLabel,
  roomModeChoices,
  supportsChoice,
  roomModeChoice,
  type RoomModeChoice
} from './winter-ffa-label'
import { HelpTooltip } from '../../components/ui/HelpTooltip'
import { ModalHeader } from '../../components/ui/ModalHeader'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { useRef, useState, type JSX, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import {
  BOT_DIFFICULTIES,
  CUSTOM_GAME_MODES,
  isBotDifficulty,
  type BotDifficulty,
  type CustomGameRoom
} from '../../../../shared/custom-games'
import {
  formatLocalMinor,
  formatPCash,
  localMinorToPcash
} from '../../../../shared/community-currency'
import type { MatchmakingMap } from '../../../../shared/matchmaking'
import { Button } from '../../components/ui/Button'
import { useTranslation } from '../i18n/i18n'
import { useCustomGamesStore } from './custom-games.store'
import { useMatchmakingStore } from './matchmaking.store'

const fieldClass =
  'h-11 w-full min-w-0 rounded-none border border-white/20 bg-black/45 px-3 text-sm text-white outline-none transition focus:border-sky-400 disabled:opacity-50'

function Field({
  label,
  children,
  className
}: {
  label: string
  children: ReactNode
  className?: string
}): JSX.Element {
  return (
    <label
      className={twMerge('grid min-w-0 gap-2 text-xs font-semibold text-neutral-300', className)}
    >
      {label}
      {children}
    </label>
  )
}

export function RoomSettingsModal({
  room,
  maps,
  disabled = false
}: {
  room: CustomGameRoom
  maps: MatchmakingMap[]
  disabled?: boolean
}): JSX.Element {
  const { t, language } = useTranslation()
  const close = useCustomGamesStore((state) => state.closeRoomSettings)
  const save = useCustomGamesStore((state) => state.updateRoom)
  const saving = useCustomGamesStore((state) => state.savingSettings)
  const error = useCustomGamesStore((state) => state.error)
  const betting = useCustomGamesStore((state) => state.betting)
  const preferredGame = usePartnerGamePreferenceStore((state) => state.game)
  const enabledModes = useMatchmakingStore((state) => state.customModes)
  const catalogUnavailable = useMatchmakingStore((state) => state.mapsStatus !== 'ready')
  const [name, setName] = useState(room.name)
  const [mode, setMode] = useState<RoomModeChoice>(roomModeChoice(room.mode, room.mapId))
  const [mapId, setMapId] = useState(room.mapId)
  const [bulkDifficulty, setBulkDifficulty] = useState<BotDifficulty | ''>('')
  const [password, setPassword] = useState('')
  const nativeReady = useWebHelperPromptStore(state => state.nativeReady)
  const [requirePguard, setRequirePguard] = useState(room.requirePguard === true)
  const needsHelper = isWebRuntime() && !nativeReady
  const [legacyMode, setLegacyMode] = useState(room.legacyMode === true)
  const [technicalTimeouts, setTechnicalTimeouts] = useState(room.technicalTimeouts ?? true)
  const [friendlyFire, setFriendlyFire] = useState(room.friendlyFire ?? room.mode !== 'arena')
  const [customMoney, setCustomMoney] = useState((room.startingMoney ?? 800) !== 800)
  const [startingMoney, setStartingMoney] = useState(String(room.startingMoney ?? 800))
  const [customRoundTime, setCustomRoundTime] = useState(room.roundTimeMinutes != null)
  const [roundTime, setRoundTime] = useState(String(room.roundTimeMinutes ?? 2))
  const [betMinor, setBetMinor] = useState<number | null>(room.betTeamStakeLocalMinor ?? null)
  const [customBetText, setCustomBetText] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)
  const modes = roomModeChoices(
    CUSTOM_GAME_MODES.filter(
      (candidate) =>
        enabledModes.includes(candidate) &&
        (!preferredGame || gameForMode(candidate) === preferredGame)
    ),
    maps
  )
  const selectedMode = backendMode(mode)
  const currentChoice = roomModeChoice(room.mode, room.mapId)
  if (
    catalogUnavailable &&
    (!preferredGame || gameForMode(room.mode) === preferredGame) &&
    !modes.includes(currentChoice)
  )
    modes.push(currentChoice)
  const modeAvailable = modes.includes(mode)
  const allowsLegacyMode = mode !== 'cs13_3v3' && mode !== 'cs13_1v1'
  const allowsMoney = selectedMode !== 'ffa' && selectedMode !== 'arena'
  const allowsRoundTime = selectedMode !== 'ffa'
  const roundTimeValid =
    !allowsRoundTime ||
    !customRoundTime ||
    (roundTime.trim() !== '' &&
      Number.isFinite(Number(roundTime)) &&
      Number(roundTime) >= 1 &&
      Number(roundTime) <= 9 &&
      Math.abs(Math.round(Number(roundTime) * 100) - Number(roundTime) * 100) <= 1e-8)
  const moneyValid =
    !allowsMoney ||
    !customMoney ||
    (Number.isInteger(Number(startingMoney)) &&
      Number(startingMoney) >= 800 &&
      Number(startingMoney) <= 16000)
  const availableMaps = maps.filter((map) => supportsChoice(map, mode))
  const selectedMapId = mapId
  const mapAvailable =
    (catalogUnavailable && mode === currentChoice && selectedMapId === room.mapId) ||
    availableMaps.some((map) => map.id === selectedMapId)

  return (
    <>
      <ModalDialog
        open
        vguiTitlebar={false}
        onClose={close}
        tabIndex={-1}
        className="custom-room-dialog my-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-none border border-white/20 bg-neutral-950 outline-none"
        labelledBy="room-settings-title"
        describedBy="room-settings-description"
      >
        <ModalHeader
          title={t('customRoom.settings')}
          titleId="room-settings-title"
          description={t('customRoom.description')}
          descriptionId="room-settings-description"
          closeLabel={t('customRoom.close')}
          busy={saving}
          onClose={close}
        />

        <form
          className="grid gap-5 p-6"
          onSubmit={(event) => {
            event.preventDefault()
            if (
              !saving &&
              !disabled &&
              modeAvailable &&
              mapAvailable &&
              moneyValid &&
              roundTimeValid
            )
              void save({
                name: name.trim(),
                mode: selectedMode,
                mapId: selectedMapId,
                ...((gameForMode(selectedMode) === 'cs16' && requirePguard) !== !!room.requirePguard
                  ? { requirePguard: gameForMode(selectedMode) === 'cs16' && requirePguard } : {}),
                technicalTimeouts,
                ...(bulkDifficulty && mode !== 'winter_ffa'
                  ? { botDifficulty: bulkDifficulty }
                  : {}),
                friendlyFire,
                legacyMode: allowsLegacyMode && legacyMode,
                startingMoney: allowsMoney && customMoney ? Number(startingMoney) : 800,
                roundTimeMinutes: allowsRoundTime && customRoundTime ? Number(roundTime) : null,
                betTeamStakeLocalMinor: betting ? betMinor : null,
                ...(password ? { password } : {})
              })
          }}
        >
          <Field label={t('customRoom.title')}>
            <input
              ref={nameRef}
              className={fieldClass}
              required
              minLength={3}
              maxLength={48}
              value={name}
              disabled={saving}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label={t('customRoom.mode')}>
              <select
                className={fieldClass}
                value={mode}
                disabled={saving}
                onChange={(event) => {
                  const nextMode = event.target.value as RoomModeChoice
                  setMode(nextMode)
                  if (!maps.some((map) => map.id === mapId && supportsChoice(map, nextMode)))
                    setMapId(maps.find((map) => supportsChoice(map, nextMode))?.id ?? '')
                }}
              >
                {!modeAvailable && (
                  <option value={mode} disabled hidden>
                    {t(customModeLabel(mode))}
                  </option>
                )}
                {modes.map((candidate) => (
                  <option key={candidate} value={candidate}>
                    {t(customModeLabel(candidate))}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('customRoom.map')}>
              <select
                className={fieldClass}
                value={selectedMapId}
                disabled={saving || !availableMaps.length}
                onChange={(event) => setMapId(event.target.value)}
              >
                {!availableMaps.length && <option value="">{t('legacy.customNoMaps')}</option>}
                {selectedMapId && !availableMaps.some((map) => map.id === selectedMapId) && (
                  <option value={selectedMapId}>{selectedMapId}</option>
                )}
                {availableMaps.map((map) => (
                  <option key={map.id} value={map.id}>
                    {map.displayName}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {room.defaultBotDifficulty && mode !== 'winter_ffa' && (
            <Field label={t('roomLobby.setAllBots')}>
              <select
                className={fieldClass}
                value={bulkDifficulty}
                disabled={saving || disabled}
                onChange={(event) => {
                  const value = event.currentTarget.value
                  setBulkDifficulty(isBotDifficulty(value) ? value : '')
                }}
              >
                <option value="">{t('roomLobby.keepDifficulties')}</option>
                {BOT_DIFFICULTIES.map((level) => (
                  <option key={level} value={level}>
                    {t(`roomLobby.difficulty.${level}`)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-neutral-200">
              <input
                type="checkbox"
                className="size-4 shrink-0 rounded-none accent-sky-400"
                checked={allowsLegacyMode && legacyMode}
                disabled={saving || disabled || !allowsLegacyMode}
                onChange={(event) => setLegacyMode(event.target.checked)}
              />
              {t('customRoom.legacyMode')}
            </label>
            <HelpTooltip text={t('customRoom.legacyModeHint')} />
          </div>
          <div className="grid gap-2">
            <label className="flex items-center gap-2 text-sm text-neutral-200">
              <input
                type="checkbox"
                className="size-4 shrink-0 rounded-none accent-sky-400"
                checked={friendlyFire}
                disabled={saving || disabled}
                onChange={(event) => setFriendlyFire(event.target.checked)}
                aria-describedby="room-friendly-fire-hint"
              />
              {t('customRoom.friendlyFire')}
            </label>
            <p id="room-friendly-fire-hint" className="min-h-5 text-xs text-neutral-400">
              {t('customRoom.friendlyFireHint')}
            </p>
          </div>
          {gameForMode(selectedMode) === 'cs16' && (
            <div className="grid gap-2">
              <label className="flex items-center gap-2 text-sm text-neutral-200">
                <input type="checkbox" className="size-4 shrink-0 rounded-none accent-sky-400"
                  checked={requirePguard} disabled={saving || disabled || (needsHelper && !requirePguard)}
                  aria-describedby={needsHelper ? 'room-pguard-hint' : undefined}
                  onChange={event => setRequirePguard(event.target.checked)} />
                {t('pguard.require')}
              </label>
              {needsHelper && (
                <div className="flex flex-wrap items-center gap-2">
                  <p id="room-pguard-hint" className="text-xs text-neutral-400">{t('pguard.hostHelper')}</p>
                  <Button type="button" variant="ghost" disabled={saving || disabled}
                    onClick={() => void verifyInstalledNativeHelper()}>{t('webHelper.checkRust')}</Button>
                </div>
              )}
            </div>
          )}
          {selectedMode !== 'ffa' && selectedMode !== 'arena' && (
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-sm text-neutral-200">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 rounded-none accent-sky-400"
                  checked={technicalTimeouts}
                  disabled={saving || disabled}
                  onChange={(event) => setTechnicalTimeouts(event.target.checked)}
                />
                {t('customRoom.technicalTimeouts')}
              </label>
              <HelpTooltip text={t('customRoom.technicalTimeoutHint')} />
            </div>
          )}
          {allowsMoney && (
            <div className="grid gap-2">
              <label className="flex items-center gap-2 text-sm text-neutral-200">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 rounded-none accent-sky-400"
                  checked={customMoney}
                  disabled={saving}
                  onChange={(event) => setCustomMoney(event.target.checked)}
                />
                {t('customRoom.customMoney')}
              </label>
              <Field label={t('customRoom.startingMoney')}>
                <input
                  type="number"
                  className={fieldClass}
                  min={800}
                  max={16000}
                  step={1}
                  required={customMoney}
                  disabled={saving || !customMoney}
                  value={customMoney ? startingMoney : '800'}
                  onChange={(event) => setStartingMoney(event.target.value)}
                  aria-describedby="room-money-hint"
                />
              </Field>
              <p id="room-money-hint" className="min-h-5 text-xs text-neutral-400">
                {t('customRoom.moneyHint')}
              </p>
            </div>
          )}
          {allowsRoundTime && (
            <div className="grid gap-2">
              <label className="flex items-center gap-2 text-sm text-neutral-200">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 rounded-none accent-sky-400"
                  checked={customRoundTime}
                  disabled={saving}
                  onChange={(event) => setCustomRoundTime(event.target.checked)}
                />
                {t('customRoom.customRoundTime')}
              </label>
              <Field label={t('customRoom.roundTime')}>
                <input
                  type="number"
                  className={fieldClass}
                  min={1}
                  max={9}
                  step={0.01}
                  required={customRoundTime}
                  disabled={saving || !customRoundTime}
                  value={customRoundTime ? roundTime : ''}
                  onChange={(event) => setRoundTime(event.target.value)}
                  aria-describedby="room-round-time-hint"
                />
              </Field>
              <p id="room-round-time-hint" className="min-h-5 text-xs text-neutral-400">
                {t('customRoom.roundTimeHint')}
              </p>
            </div>
          )}
          <div className="grid gap-2">
            <Field label={t('customRoom.password')}>
              <input
                className={fieldClass}
                value={password}
                disabled={saving}
                type="password"
                autoComplete="new-password"
                maxLength={64}
                minLength={4}
                placeholder={t(
                  room.hasPassword ? 'customRoom.replacePassword' : 'customRoom.optionalPassword'
                )}
                onChange={(event) => setPassword(event.target.value)}
              />
            </Field>
            <p className="min-h-5 text-xs text-neutral-400">
              {room.hasPassword ? t('customRoom.passwordHint') : ''}
            </p>
          </div>
          {betting && (
            <div className="grid gap-2 border border-white/15 bg-black/25 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                {t('customRoom.betTitle')}
              </div>
              <p id="room-bet-hint" className="min-h-10 text-xs text-neutral-400">
                {t('customRoom.betHint')}
              </p>
              <div
                className="grid grid-cols-3 gap-1.5 sm:grid-cols-6"
                role="group"
                aria-label={t('customRoom.betPerTeam')}
                aria-describedby="room-bet-hint"
              >
                <button
                  type="button"
                  className={twMerge(
                    'flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-none border border-white/30 px-1 text-xs text-neutral-200',
                    betMinor === null && 'border-amber-200 bg-amber-200/15 text-amber-100'
                  )}
                  aria-pressed={betMinor === null}
                  disabled={saving}
                  onClick={() => {
                    setBetMinor(null)
                    setCustomBetText('')
                  }}
                >
                  {t('customRoom.betNoBet')}
                </button>
                {betting.presets.map((preset) => (
                  <button
                    key={preset.localMinor}
                    type="button"
                    className={twMerge(
                      'flex h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-none border border-white/30 px-1 tabular-nums',
                      betMinor === preset.localMinor &&
                        'border-amber-200 bg-amber-200/15 text-amber-100'
                    )}
                    aria-pressed={betMinor === preset.localMinor}
                    disabled={saving}
                    onClick={() => {
                      setBetMinor(preset.localMinor)
                      setCustomBetText('')
                    }}
                  >
                    <span className="text-sm font-semibold leading-none">
                      {formatLocalMinor(preset.localMinor, betting.currency.symbol, language)}
                    </span>
                    <span className="text-[10px] text-neutral-300">
                      {t('customRoom.betPcashValue', {
                        amount: formatPCash(preset.pcash, language)
                      })}
                    </span>
                  </button>
                ))}
              </div>
              {betting.custom.enabled && (
                <label className="flex flex-wrap items-center gap-2 text-xs text-neutral-200">
                  <span className="shrink-0">{t('customRoom.betCustom')}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="text-sm">{betting.currency.symbol}</span>
                    <input
                      type="number"
                      min={0.01}
                      step={0.01}
                      inputMode="decimal"
                      value={customBetText}
                      disabled={saving}
                      placeholder={t('customRoom.betCustomPlaceholder')}
                      onChange={(event) => {
                        const next = event.target.value
                        setCustomBetText(next)
                        const minor = Math.round(Number(next) * 100)
                        const pcash =
                          Number.isFinite(minor) && minor >= 1
                            ? localMinorToPcash(minor, betting.currency.localPerPcashMicros)
                            : 0
                        setBetMinor(pcash >= 1 && pcash <= 1_000_000 ? minor : null)
                      }}
                      className="h-8 w-28 rounded-none border border-white/30 bg-black/40 px-2 text-sm tabular-nums text-white outline-none focus:border-amber-200"
                      aria-label={t('customRoom.betCustom')}
                    />
                  </span>
                  {customBetText && betMinor !== null ? (
                    <span className="tabular-nums text-neutral-300">
                      {t('customRoom.betPcashValue', {
                        amount: formatPCash(
                          localMinorToPcash(betMinor, betting.currency.localPerPcashMicros),
                          language
                        )
                      })}
                    </span>
                  ) : (
                    <span className="tabular-nums text-neutral-400">—</span>
                  )}
                </label>
              )}
            </div>
          )}
          <p className="h-12 overflow-y-auto text-sm text-red-400" role="status">
            {error ? t('customRoom.saveFailed') : ''}
          </p>
          <footer className="flex justify-end gap-3 border-t border-white/10 pt-5">
            <Button
              type="submit"
              className="min-w-40"
              disabled={
                disabled ||
                saving ||
                !modeAvailable ||
                !mapAvailable ||
                !moneyValid ||
                !roundTimeValid ||
                name.trim().length < 3
              }
              aria-busy={saving}
            >
              <span className="flex size-4 items-center justify-center">
                {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
              </span>
              {t('customRoom.save')}
            </Button>
          </footer>
        </form>
      </ModalDialog>
    </>
  )
}
