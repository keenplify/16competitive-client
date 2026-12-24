import { verifyInstalledNativeHelper } from './native-helper-action'
import { isWebRuntime } from '../../web-runtime'
import { useWebHelperPromptStore } from './web-helper-prompt.store'
import { gameForMode } from '../../../../shared/game-version'
import { usePartnerGamePreferenceStore } from '../settings/partner-game-preference.store'
import {
  backendMode,
  betRuleChoice,
  needsBet,
  waitsForBet,
  roomHalfRounds,
  roomModeChoices,
  supportsChoice,
  supportsClassicMode,
  roomModeChoice,
  type RoomModeChoice
} from './winter-ffa-label'
import { CustomGameModePicker } from './CustomGameModePicker'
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
  roomHalfRoundsOf,
  type BotDifficulty,
  type CustomGameRoom
} from '../../../../shared/custom-games'
import { formatLocalMinor, localMinorToPcash } from '../../../../shared/community-currency'
import type { MatchmakingMap } from '../../../../shared/matchmaking'
import { Button } from '../../components/ui/Button'
import { useTranslation } from '../i18n/i18n'
import { useCustomGamesStore } from './custom-games.store'
import { rememberFreezeTime, rememberRoomSettings } from './room-freeze-time-preference'
import { useMatchmakingStore } from './matchmaking.store'

const fieldClass =
  'h-10 w-full min-w-0 rounded-none border border-white/20 bg-black/45 px-3 text-sm text-white outline-none transition focus:border-sky-400 disabled:opacity-50'
const checkboxClass = 'size-4 shrink-0 rounded-none accent-sky-400'
const toggleClass = 'flex min-h-6 min-w-0 items-center gap-2 text-sm text-neutral-200'
const hintClass = 'min-h-4 text-xs leading-4 text-neutral-400'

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
      className={twMerge('grid min-w-0 gap-1.5 text-xs font-semibold text-neutral-300', className)}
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
  const [mode, setMode] = useState<RoomModeChoice>(
    roomModeChoice(room.mode, room.mapId, roomHalfRoundsOf(room))
  )
  const [mapId, setMapId] = useState(room.mapId)
  const [bulkDifficulty, setBulkDifficulty] = useState<BotDifficulty | ''>('')
  const [password, setPassword] = useState('')
  const nativeReady = useWebHelperPromptStore((state) => state.nativeReady)
  const [requirePguard, setRequirePguard] = useState(room.requirePguard === true)
  const needsHelper = isWebRuntime() && !nativeReady
  const [technicalTimeouts, setTechnicalTimeouts] = useState(room.technicalTimeouts ?? true)
  const [fadeToBlack, setFadeToBlack] = useState(room.fadeToBlack === true)
  const [disableBreaks, setDisableBreaks] = useState(room.disableBreaks === true)
  const [classicMode, setClassicMode] = useState(room.classicMode === true)
  const [friendlyFire, setFriendlyFire] = useState(room.friendlyFire ?? room.mode !== 'arena')
  const [customMoney, setCustomMoney] = useState((room.startingMoney ?? 800) !== 800)
  const [startingMoney, setStartingMoney] = useState(String(room.startingMoney ?? 800))
  const [customRoundTime, setCustomRoundTime] = useState(room.roundTimeMinutes != null)
  const [roundTime, setRoundTime] = useState(String(room.roundTimeMinutes ?? 2))
  const [customFreezeTime, setCustomFreezeTime] = useState(room.freezeTimeSeconds != null)
  const [freezeTime, setFreezeTime] = useState(String(room.freezeTimeSeconds ?? 6))
  const [betMinor, setBetMinor] = useState<number | null>(room.betTeamStakeLocalMinor ?? null)
  const [customBetText, setCustomBetText] = useState('')
  // The owner picked a format that needs a bet before choosing the bet.
  const [pickedBetFormat, setPickedBetFormat] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const modes = roomModeChoices(
    CUSTOM_GAME_MODES.filter(
      (candidate) =>
        enabledModes.includes(candidate) &&
        (!preferredGame || gameForMode(candidate) === preferredGame)
    ),
    maps
  )
  // In a community that plays no-bet Legacy 1.3 rooms as race to 5, the other
  // formats need a bet and race to 5 has none: without a bet the room shows and
  // saves race to 5, and a bet moves a race to 5 room to race to 30. Where bets
  // are offered the other formats stay selectable: picking one asks for a bet.
  const raceToFiveIsNoBet = room.noBetRaceToFive === true
  const hasBet = Boolean(betting) && betMinor !== null
  const noBetRaceToFive = raceToFiveIsNoBet && !hasBet
  const needsBetChoice =
    Boolean(betting) && waitsForBet(mode, raceToFiveIsNoBet, hasBet, pickedBetFormat)
  const shownMode: RoomModeChoice = needsBetChoice
    ? mode
    : betRuleChoice(mode, raceToFiveIsNoBet, hasBet)
  const betOnlyModes = betting ? [] : modes.filter((choice) => needsBet(choice, noBetRaceToFive))
  const showBetRule =
    raceToFiveIsNoBet && modes.some((choice) => backendMode(choice) === 'cs13_3v3')
  const selectedMode = backendMode(mode)
  const currentChoice = roomModeChoice(room.mode, room.mapId, roomHalfRoundsOf(room))
  if (
    catalogUnavailable &&
    (!preferredGame || gameForMode(room.mode) === preferredGame) &&
    !modes.includes(currentChoice)
  )
    modes.push(currentChoice)
  const modeAvailable = modes.includes(shownMode)
  const showModes = modes.length > 1 || !modeAvailable
  const allowsClassicMode = supportsClassicMode(shownMode)
  const allowsMoney = selectedMode !== 'ffa' && selectedMode !== 'arena'
  const allowsRoundTime = selectedMode !== 'ffa'
  const freezeTimeValid =
    !allowsRoundTime ||
    !customFreezeTime ||
    (freezeTime.trim() !== '' &&
      Number.isInteger(Number(freezeTime)) &&
      Number(freezeTime) >= 0 &&
      Number(freezeTime) <= 20)
  const roundTimeValid =
    !allowsRoundTime ||
    !customRoundTime ||
    (roundTime.trim() !== '' &&
      Number.isFinite(Number(roundTime)) &&
      Number(roundTime) >= 0.1 &&
      Number(roundTime) <= 60 &&
      Math.abs(Math.round(Number(roundTime) * 100) - Number(roundTime) * 100) <= 1e-8)
  const moneyValid =
    !allowsMoney ||
    !customMoney ||
    (Number.isInteger(Number(startingMoney)) &&
      Number(startingMoney) >= 800 &&
      Number(startingMoney) <= 16000)
  const availableMaps = maps.filter((map) => supportsChoice(map, shownMode))
  const selectedMapId = mapId
  const mapAvailable =
    (catalogUnavailable && shownMode === currentChoice && selectedMapId === room.mapId) ||
    availableMaps.some((map) => map.id === selectedMapId)
  // With a bet set the server assigns bot levels, as it does for matchmaking bets.
  const showBotDifficulty =
    Boolean(room.defaultBotDifficulty) && mode !== 'winter_ffa' && !(betting && betMinor !== null)

  return (
    <>
      <ModalDialog
        open
        vguiTitlebar={false}
        onClose={close}
        tabIndex={-1}
        className="custom-room-dialog my-auto flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-4xl flex-col overflow-hidden rounded-none border border-white/20 bg-neutral-950 outline-none"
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
          className="shrink-0 py-4"
        />

        {/* Only the settings area may scroll; the footer stays pinned below it. */}
        <form
          className="room-settings-form flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault()
            if (
              !saving &&
              !disabled &&
              !needsBetChoice &&
              modeAvailable &&
              mapAvailable &&
              moneyValid &&
              roundTimeValid &&
              freezeTimeValid
            ) {
              const chosenFreezeTime =
                allowsRoundTime && customFreezeTime ? Number(freezeTime) : null
              void save({
                name: name.trim(),
                mode: selectedMode,
                ...(roomHalfRounds(shownMode) ? { halfRounds: roomHalfRounds(shownMode) } : {}),
                mapId: selectedMapId,
                ...((gameForMode(selectedMode) === 'cs16' && requirePguard) !== !!room.requirePguard
                  ? { requirePguard: gameForMode(selectedMode) === 'cs16' && requirePguard }
                  : {}),
                technicalTimeouts,
                fadeToBlack: selectedMode !== 'ffa' && selectedMode !== 'arena' && fadeToBlack,
                disableBreaks: selectedMode !== 'ffa' && selectedMode !== 'arena' && disableBreaks,
                ...(bulkDifficulty && showBotDifficulty ? { botDifficulty: bulkDifficulty } : {}),
                friendlyFire,
                classicMode: allowsClassicMode && classicMode,
                startingMoney: allowsMoney && customMoney ? Number(startingMoney) : 800,
                roundTimeMinutes: allowsRoundTime && customRoundTime ? Number(roundTime) : null,
                freezeTimeSeconds: chosenFreezeTime,
                betTeamStakeLocalMinor: betting ? betMinor : null,
                ...(password ? { password } : {})
              }).then((saved) => {
                // FFA has no freeze time; switching to it must not forget the owner's choice.
                if (saved && allowsRoundTime) rememberFreezeTime(room.ownerId, chosenFreezeTime)
                if (saved)
                  rememberRoomSettings(room.ownerId, {
                    mode: shownMode,
                    name: name.trim(),
                    mapId: selectedMapId,
                    technicalTimeouts,
                    ...(selectedMode !== 'ffa' && selectedMode !== 'arena' ? { fadeToBlack } : {}),
                    ...(selectedMode !== 'ffa' && selectedMode !== 'arena'
                      ? { disableBreaks }
                      : {}),
                    ...(selectedMode !== 'arena' ? { friendlyFire } : {}),
                    ...(allowsMoney
                      ? { startingMoney: customMoney ? Number(startingMoney) : null }
                      : {}),
                    ...(allowsRoundTime
                      ? { roundTimeMinutes: customRoundTime ? Number(roundTime) : null }
                      : {})
                  })
              })
            }
          }}
        >
          <div className="room-settings-body grid min-h-0 flex-1 content-start gap-x-6 gap-y-4 overflow-y-auto p-5 md:grid-cols-2">
            <div className="grid min-w-0 content-start gap-3">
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
              <div className={twMerge('grid items-end gap-3', showModes && 'sm:grid-cols-2')}>
                {/* One mode leaves nothing to choose. */}
                {showModes && (
                  <CustomGameModePicker
                    mode={shownMode}
                    choices={modes}
                    disabledChoices={betOnlyModes}
                    describedBy={showBetRule ? 'room-bet-rule' : undefined}
                    raceToFiveIsNoBet={raceToFiveIsNoBet}
                    disabled={saving}
                    selectClassName={fieldClass}
                    onChange={(nextMode) => {
                      setMode(nextMode)
                      setPickedBetFormat(needsBet(nextMode, raceToFiveIsNoBet))
                      // Race to 5 is the no-bet format there, so choosing it drops the bet.
                      if (raceToFiveIsNoBet && nextMode === 'cs13_3v3_race5') {
                        setBetMinor(null)
                        setCustomBetText('')
                      }
                      if (!maps.some((map) => map.id === mapId && supportsChoice(map, nextMode)))
                        setMapId(maps.find((map) => supportsChoice(map, nextMode))?.id ?? '')
                    }}
                  />
                )}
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
              {/* Reserved while the rule applies, so switching modes never shifts the form. */}
              {showBetRule && (
                <p id="room-bet-rule" className={twMerge(hintClass, '-mt-1 min-h-8')}>
                  {needsBetChoice ? (
                    <span className="text-amber-200">{t('customRoom.chooseBetForFormat')}</span>
                  ) : selectedMode === 'cs13_3v3' ? (
                    t('customRoom.raceToFiveNeedsBet')
                  ) : (
                    ''
                  )}
                </p>
              )}
              <div className="grid gap-x-3 gap-y-1 sm:grid-cols-2">
                <Field
                  label={t('customRoom.password')}
                  className={showBotDifficulty ? undefined : 'sm:col-span-2'}
                >
                  <input
                    className={fieldClass}
                    value={password}
                    disabled={saving}
                    type="password"
                    autoComplete="new-password"
                    maxLength={64}
                    minLength={4}
                    placeholder={t(
                      room.hasPassword
                        ? 'customRoom.replacePassword'
                        : 'customRoom.optionalPassword'
                    )}
                    aria-describedby="room-password-hint"
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </Field>
                {showBotDifficulty && (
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
                <p id="room-password-hint" className={twMerge(hintClass, 'sm:col-span-2')}>
                  {room.hasPassword ? t('customRoom.passwordHint') : ''}
                </p>
              </div>
            </div>

            <div className="grid min-w-0 content-start gap-3">
              {/* Counter-Strike 1.3 rooms have no Legacy rules to switch on. */}
              {allowsClassicMode && (
                <div className="grid gap-1">
                  <label className={toggleClass}>
                    <input
                      type="checkbox"
                      className={checkboxClass}
                      checked={classicMode}
                      disabled={saving || disabled}
                      aria-describedby="room-classic-hint"
                      onChange={(event) => setClassicMode(event.target.checked)}
                    />
                    {t('classic.title')}
                  </label>
                  <p id="room-classic-hint" className={hintClass}>
                    {t('customRoom.classicModeHint')}
                  </p>
                </div>
              )}
              <div className="flex items-center gap-2">
                <label className={toggleClass}>
                  <input
                    type="checkbox"
                    className={checkboxClass}
                    checked={friendlyFire}
                    disabled={saving || disabled}
                    onChange={(event) => setFriendlyFire(event.target.checked)}
                  />
                  {t('customRoom.friendlyFire')}
                </label>
                <HelpTooltip text={t('customRoom.friendlyFireHint')} />
              </div>
              {gameForMode(selectedMode) === 'cs16' && (
                <div className="grid gap-1">
                  <label className={toggleClass}>
                    <input
                      type="checkbox"
                      className={checkboxClass}
                      checked={requirePguard}
                      disabled={saving || disabled || (needsHelper && !requirePguard)}
                      aria-describedby={needsHelper ? 'room-pguard-hint' : undefined}
                      onChange={(event) => setRequirePguard(event.target.checked)}
                    />
                    {t('pguard.require')}
                  </label>
                  {needsHelper && (
                    <div className="flex flex-wrap items-center gap-2">
                      <p id="room-pguard-hint" className={hintClass}>
                        {t('pguard.hostHelper')}
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-8 px-2 text-xs"
                        disabled={saving || disabled}
                        onClick={() => void verifyInstalledNativeHelper()}
                      >
                        {t('webHelper.checkRust')}
                      </Button>
                    </div>
                  )}
                </div>
              )}
              {selectedMode !== 'ffa' && selectedMode !== 'arena' && (
                <div className="flex items-center gap-2">
                  <label className={toggleClass}>
                    <input
                      type="checkbox"
                      className={checkboxClass}
                      checked={technicalTimeouts}
                      disabled={saving || disabled}
                      onChange={(event) => setTechnicalTimeouts(event.target.checked)}
                    />
                    {t('customRoom.technicalTimeouts')}
                  </label>
                  <HelpTooltip text={t('customRoom.technicalTimeoutHint')} />
                </div>
              )}
              {selectedMode !== 'ffa' && selectedMode !== 'arena' && (
                <div className="flex items-center gap-2">
                  <label className={toggleClass}>
                    <input
                      type="checkbox"
                      className={checkboxClass}
                      checked={fadeToBlack}
                      disabled={saving || disabled}
                      onChange={(event) => setFadeToBlack(event.target.checked)}
                    />
                    {t('customRoom.fadeToBlack')}
                  </label>
                  <HelpTooltip text={t('customRoom.fadeToBlackHint')} />
                </div>
              )}
              {selectedMode !== 'ffa' && selectedMode !== 'arena' && (
                <div className="flex items-center gap-2">
                  <label className={toggleClass}>
                    <input
                      type="checkbox"
                      className={checkboxClass}
                      checked={disableBreaks}
                      disabled={saving || disabled}
                      onChange={(event) => setDisableBreaks(event.target.checked)}
                    />
                    {t('customRoom.disableBreaks')}
                  </label>
                  <HelpTooltip text={t('customRoom.disableBreaksHint')} />
                </div>
              )}
              {allowsMoney && (
                <div className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-x-3 gap-y-1">
                  <label className={toggleClass}>
                    <input
                      type="checkbox"
                      className={checkboxClass}
                      checked={customMoney}
                      disabled={saving}
                      onChange={(event) => setCustomMoney(event.target.checked)}
                    />
                    {t('customRoom.customMoney')}
                  </label>
                  <input
                    type="number"
                    className={fieldClass}
                    min={800}
                    max={16000}
                    step={1}
                    required={customMoney}
                    disabled={saving || !customMoney}
                    value={customMoney ? startingMoney : '800'}
                    // Digits only, so the amount cannot go negative, and never past the most
                    // a player can hold. The minimum waits for blur: "1" may be the start of 1600.
                    onChange={(event) => {
                      const digits = event.target.value.replace(/\D/g, '')
                      setStartingMoney(digits && Number(digits) > 16000 ? '16000' : digits)
                    }}
                    onBlur={() => {
                      if (startingMoney === '' || Number(startingMoney) < 800)
                        setStartingMoney('800')
                    }}
                    aria-label={t('customRoom.startingMoney')}
                    aria-describedby="room-money-hint"
                  />
                  <p id="room-money-hint" className={twMerge(hintClass, 'col-span-2')}>
                    {t('customRoom.moneyHint')}
                  </p>
                </div>
              )}
              {allowsRoundTime && (
                <div className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-x-3 gap-y-1">
                  <label className={toggleClass}>
                    <input
                      type="checkbox"
                      className={checkboxClass}
                      checked={customRoundTime}
                      disabled={saving}
                      onChange={(event) => setCustomRoundTime(event.target.checked)}
                    />
                    {t('customRoom.customRoundTime')}
                  </label>
                  <input
                    type="number"
                    className={fieldClass}
                    min={0.1}
                    max={60}
                    step={0.01}
                    required={customRoundTime}
                    disabled={saving || !customRoundTime}
                    value={customRoundTime ? roundTime : ''}
                    onChange={(event) => setRoundTime(event.target.value)}
                    aria-label={t('customRoom.roundTime')}
                    aria-describedby="room-round-time-hint"
                  />
                  <p id="room-round-time-hint" className={twMerge(hintClass, 'col-span-2')}>
                    {t('customRoom.roundTimeHint')}
                  </p>
                </div>
              )}
              {allowsRoundTime && (
                <div className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-x-3 gap-y-1">
                  <label className={toggleClass}>
                    <input
                      type="checkbox"
                      className={checkboxClass}
                      checked={customFreezeTime}
                      disabled={saving}
                      onChange={(event) => setCustomFreezeTime(event.target.checked)}
                    />
                    {t('customRoom.customFreezeTime')}
                  </label>
                  <input
                    type="number"
                    className={fieldClass}
                    min={0}
                    max={20}
                    step={1}
                    required={customFreezeTime}
                    disabled={saving || !customFreezeTime}
                    value={customFreezeTime ? freezeTime : ''}
                    onChange={(event) => setFreezeTime(event.target.value)}
                    aria-label={t('customRoom.freezeTime')}
                    aria-describedby="room-freeze-time-hint"
                  />
                  <p id="room-freeze-time-hint" className={twMerge(hintClass, 'col-span-2')}>
                    {t('customRoom.freezeTimeHint')}
                  </p>
                </div>
              )}
            </div>

            {betting && (
              <div className="grid min-w-0 gap-2 border border-white/15 bg-black/25 p-3 md:col-span-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                  {t('customRoom.betTitle')}
                </div>
                <p id="room-bet-hint" className={hintClass}>
                  {t('customRoom.betHint')}
                </p>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div
                    className="flex flex-wrap gap-1.5"
                    role="group"
                    aria-label={t('customRoom.betPerTeam')}
                    aria-describedby="room-bet-hint"
                  >
                    <button
                      type="button"
                      className={twMerge(
                        'flex h-10 min-w-20 flex-col items-center justify-center gap-0.5 rounded-none border border-white/30 px-3 text-xs text-neutral-200',
                        betMinor === null && 'border-amber-200 bg-amber-200/15 text-amber-100'
                      )}
                      aria-pressed={betMinor === null}
                      disabled={saving}
                      onClick={() => {
                        setBetMinor(null)
                        setCustomBetText('')
                        setPickedBetFormat(false)
                      }}
                    >
                      {t('customRoom.betNoBet')}
                    </button>
                    {betting.presets.map((preset) => (
                      <button
                        key={preset.localMinor}
                        type="button"
                        className={twMerge(
                          'flex h-10 min-w-20 flex-col items-center justify-center gap-0.5 rounded-none border border-white/30 px-3 tabular-nums',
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
                          className="h-10 w-28 rounded-none border border-white/30 bg-black/40 px-2 text-sm tabular-nums text-white outline-none focus:border-amber-200"
                          aria-label={t('customRoom.betCustom')}
                        />
                      </span>
                    </label>
                  )}
                </div>
              </div>
            )}
          </div>

          <footer className="room-settings-footer flex shrink-0 items-center gap-4 border-t border-white/10 px-5 py-3">
            <p
              className="h-10 min-w-0 flex-1 overflow-y-auto text-sm leading-5 text-red-400"
              role="status"
            >
              {error ? t('customRoom.saveFailed') : ''}
            </p>
            <Button
              type="submit"
              className="min-w-40 shrink-0"
              disabled={
                disabled ||
                saving ||
                needsBetChoice ||
                !modeAvailable ||
                !mapAvailable ||
                !moneyValid ||
                !roundTimeValid ||
                !freezeTimeValid ||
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
