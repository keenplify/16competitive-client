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
import { RoomEditorDialog } from './RoomEditorDialog'
import { RoomRuleOptions, SwitchRow } from './RoomRuleOptions'
import type { RoomRules } from './RoomRuleOptions'
import { RoomBetPicker } from './RoomBetPicker'
import { useState, type JSX } from 'react'
import { LoaderCircle } from 'lucide-react'
import {
  BOT_DIFFICULTIES,
  CUSTOM_GAME_MODES,
  isBotDifficulty,
  roomHalfRoundsOf,
  type BotDifficulty,
  type CustomGameRoom
} from '../../../../shared/custom-games'
import type { MatchmakingMap } from '../../../../shared/matchmaking'
import { Button } from '../../components/ui/Button'
import { useTranslation } from '../i18n/i18n'
import { useCustomGamesStore } from './custom-games.store'
import { rememberFreezeTime, rememberRoomSettings } from './room-freeze-time-preference'
import { defaultRoomName, roomNameToRemember } from './room-default-name'
import { useAuthStore } from '../auth/auth.store'
import { useMatchmakingStore } from './matchmaking.store'

export function RoomSettingsModal({
  room,
  maps,
  disabled = false
}: {
  room: CustomGameRoom
  maps: MatchmakingMap[]
  disabled?: boolean
}): JSX.Element {
  const { t } = useTranslation()
  const close = useCustomGamesStore((state) => state.closeRoomSettings)
  const save = useCustomGamesStore((state) => state.updateRoom)
  const saving = useCustomGamesStore((state) => state.savingSettings)
  const error = useCustomGamesStore((state) => state.error)
  const betting = useCustomGamesStore((state) => state.betting)
  const preferredGame = usePartnerGamePreferenceStore((state) => state.game)
  const enabledModes = useMatchmakingStore((state) => state.customModes)
  const catalogUnavailable = useMatchmakingStore((state) => state.mapsStatus !== 'ready')
  const username = useAuthStore((state) => state.session?.player.username)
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
  const [rules, setRules] = useState<RoomRules>({
    classicMode: room.classicMode === true,
    friendlyFire: room.friendlyFire ?? room.mode !== 'arena',
    technicalTimeouts: room.technicalTimeouts ?? true,
    fadeToBlack: room.fadeToBlack === true,
    disableBreaks: room.disableBreaks === true,
    knifeRound: room.knifeRound === true,
    startingMoney: (room.startingMoney ?? 800) === 800 ? null : room.startingMoney,
    roundTimeMinutes: room.roundTimeMinutes ?? null,
    freezeTimeSeconds: room.freezeTimeSeconds ?? null
  })
  const [betMinor, setBetMinor] = useState<number | null>(room.betTeamStakeLocalMinor ?? null)
  const [customBetText, setCustomBetText] = useState('')
  // The owner picked a format that needs a bet before choosing the bet.
  const [pickedBetFormat, setPickedBetFormat] = useState(false)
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
  // Only race to 5 is played without a bet there, so the other formats offer no "No bet".
  const allowNoBet = !needsBet(shownMode, raceToFiveIsNoBet)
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
  const allowsClassicMode = supportsClassicMode(shownMode)
  const allowsMoney = selectedMode !== 'ffa' && selectedMode !== 'arena'
  const allowsRoundTime = selectedMode !== 'ffa'
  const knifeRoundChanged = rules.knifeRound !== (room.knifeRound === true)
  const { startingMoney = null, roundTimeMinutes = null, freezeTimeSeconds } = rules
  const freezeTimeValid =
    !allowsRoundTime ||
    freezeTimeSeconds === null ||
    (Number.isInteger(freezeTimeSeconds) && freezeTimeSeconds >= 0 && freezeTimeSeconds <= 20)
  const roundTimeValid =
    !allowsRoundTime ||
    roundTimeMinutes === null ||
    (roundTimeMinutes >= 0.1 &&
      roundTimeMinutes <= 60 &&
      Math.abs(Math.round(roundTimeMinutes * 100) - roundTimeMinutes * 100) <= 1e-8)
  const moneyValid =
    !allowsMoney ||
    startingMoney === null ||
    (Number.isInteger(startingMoney) && startingMoney >= 800 && startingMoney <= 16000)
  const availableMaps = maps.filter((map) => supportsChoice(map, shownMode))
  const selectedMapId = mapId
  const mapAvailable =
    (catalogUnavailable && shownMode === currentChoice && selectedMapId === room.mapId) ||
    availableMaps.some((map) => map.id === selectedMapId)
  // With a bet set the server assigns bot levels, as it does for matchmaking bets.
  const showBotDifficulty =
    Boolean(room.defaultBotDifficulty) && mode !== 'winter_ffa' && !(betting && betMinor !== null)

  return (
    <RoomEditorDialog
      idPrefix="room-settings"
      title={t('customRoom.settings')}
      description={t('customRoom.description')}
      closeLabel={t('customRoom.close')}
      busy={saving}
      onClose={close}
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
          const chosenFreezeTime = allowsRoundTime ? freezeTimeSeconds : null
          void save({
            name: name.trim(),
            mode: selectedMode,
            ...(roomHalfRounds(shownMode) ? { halfRounds: roomHalfRounds(shownMode) } : {}),
            mapId: selectedMapId,
            ...((gameForMode(selectedMode) === 'cs16' && requirePguard) !== !!room.requirePguard
              ? { requirePguard: gameForMode(selectedMode) === 'cs16' && requirePguard }
              : {}),
            technicalTimeouts: rules.technicalTimeouts,
            fadeToBlack: allowsMoney && rules.fadeToBlack,
            disableBreaks: allowsMoney && rules.disableBreaks,
            // The room keeps its value in a mode without rounds; older backends do not know it.
            ...(knifeRoundChanged ? { knifeRound: rules.knifeRound } : {}),
            ...(bulkDifficulty && showBotDifficulty ? { botDifficulty: bulkDifficulty } : {}),
            friendlyFire: rules.friendlyFire,
            classicMode: allowsClassicMode && rules.classicMode,
            startingMoney: allowsMoney ? (startingMoney ?? 800) : 800,
            roundTimeMinutes: allowsRoundTime ? roundTimeMinutes : null,
            freezeTimeSeconds: chosenFreezeTime,
            betTeamStakeLocalMinor: betting ? betMinor : null,
            ...(password ? { password } : {})
          }).then((saved) => {
            // FFA has no freeze time; switching to it must not forget the owner's choice.
            if (saved && allowsRoundTime) rememberFreezeTime(room.ownerId, chosenFreezeTime)
            if (saved)
              rememberRoomSettings(room.ownerId, {
                mode: shownMode,
                name: roomNameToRemember(name.trim(), defaultRoomName(username ?? 'Player', t)),
                mapId: selectedMapId,
                technicalTimeouts: rules.technicalTimeouts,
                ...(allowsMoney ? { fadeToBlack: rules.fadeToBlack } : {}),
                ...(allowsMoney ? { disableBreaks: rules.disableBreaks } : {}),
                ...(knifeRoundChanged ? { knifeRound: rules.knifeRound } : {}),
                ...(selectedMode !== 'arena' ? { friendlyFire: rules.friendlyFire } : {}),
                ...(allowsMoney ? { startingMoney } : {}),
                ...(allowsRoundTime ? { roundTimeMinutes } : {})
              })
          })
        }
      }}
      name={name}
      nameMinLength={3}
      onNameChange={setName}
      password={password}
      passwordMinLength={4}
      passwordPlaceholder={t(
        room.hasPassword ? 'customRoom.replacePassword' : 'customRoom.optionalPassword'
      )}
      passwordHint={room.hasPassword ? t('customRoom.passwordHint') : undefined}
      onPasswordChange={setPassword}
      mode={shownMode}
      choices={modes}
      disabledChoices={betOnlyModes}
      raceToFiveIsNoBet={raceToFiveIsNoBet}
      showBetRule={showBetRule}
      needsBetChoice={needsBetChoice}
      onModeChange={(nextMode) => {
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
      maps={availableMaps}
      selectedMapId={selectedMapId}
      onMapChange={setMapId}
      rules={
        <RoomRuleOptions
          editing
          mode={shownMode}
          rules={rules}
          disabled={saving || disabled}
          onChange={(change) => setRules({ ...rules, ...change })}
        >
          {gameForMode(selectedMode) === 'cs16' && (
            <>
              <SwitchRow
                label={t('pguard.require')}
                describedBy={needsHelper ? 'room-pguard-hint' : undefined}
                checked={requirePguard}
                disabled={saving || disabled || (needsHelper && !requirePguard)}
                onChange={setRequirePguard}
              />
              {needsHelper && (
                <div className="flex flex-wrap items-center gap-2 py-1">
                  <p id="room-pguard-hint" className="text-xs leading-4 text-neutral-400">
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
            </>
          )}
          {showBotDifficulty && (
            <label className="grid gap-1.5 py-2 text-sm text-neutral-200">
              {t('roomLobby.setAllBots')}
              <select
                className="h-9 w-full min-w-0 rounded-none border border-white/15 bg-black/45 px-2 text-sm text-white outline-none transition focus:border-sky-400"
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
            </label>
          )}
        </RoomRuleOptions>
      }
      bet={
        betting && (
          <RoomBetPicker
            betting={betting}
            betMinor={betMinor}
            customBetText={customBetText}
            allowNoBet={allowNoBet}
            disabled={saving}
            hintId="room-bet-hint"
            className="shrink-0"
            onChange={(nextBet, nextText) => {
              setBetMinor(nextBet)
              setCustomBetText(nextText)
              if (nextBet === null && nextText === '' && allowNoBet) setPickedBetFormat(false)
            }}
          />
        )
      }
      error={error ? t('customRoom.saveFailed') : ''}
      actions={
        <Button
          type="submit"
          className="min-w-40 shrink-0"
          disabled={
            disabled ||
            saving ||
            needsBetChoice ||
            !modeAvailable ||
            !mapAvailable ||
            name.trim().length < 3
          }
          aria-busy={saving}
        >
          <span className="flex size-4 items-center justify-center">
            {saving && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
          </span>
          {t('customRoom.save')}
        </Button>
      }
    />
  )
}
