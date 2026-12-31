import { highlightBusyToast } from './highlight-busy-toast'
import { customRoomErrorOffersTopUp } from './custom-room-top-up'
import { TopUpNow } from '../skins/TopUpNow'
import {
  backendMode,
  needsBet,
  roomHalfRounds,
  roomModeChoices,
  supportsChoice,
  supportsClassicMode,
  type RoomModeChoice
} from './winter-ffa-label'
import { RoomEditorDialog } from './RoomEditorDialog'
import { RoomRuleOptions } from './RoomRuleOptions'
import type { RoomRules } from './RoomRuleOptions'
import { RoomBetPicker } from './RoomBetPicker'
import { usePartnerGamePreferenceStore } from '../settings/partner-game-preference.store'
import { gameForMode } from '../../../../shared/game-version'
import { useState, type FormEvent, type JSX } from 'react'
import { CUSTOM_GAME_MODES, isCustomGameMode } from '../../../../shared/custom-games'
import type { MatchmakingMap } from '../../../../shared/matchmaking'
import { Button } from '../../components/ui/Button'
import { FindMatchButton } from './FindMatchButton'
import { useCustomGamesStore } from './custom-games.store'
import {
  rememberFreezeTime,
  rememberRoomSettings,
  savedFreezeTime,
  savedRoomSettings
} from './room-freeze-time-preference'
import { defaultRoomName, initialRoomName, roomNameToRemember } from './room-default-name'
import { useAuthStore } from '../auth/auth.store'
import { useMatchmakingStore } from './matchmaking.store'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { useTranslation } from '../i18n/i18n'
import { LoaderCircle, LockKeyhole } from 'lucide-react'

interface CreateCustomGameModalProps {
  onDownloadClick?: () => void
  maps: MatchmakingMap[]
  disabled?: boolean
}

export function CreateCustomGameModal({
  onDownloadClick,
  maps,
  disabled = false
}: CreateCustomGameModalProps): JSX.Element {
  const { t } = useTranslation()
  const preferredGame = usePartnerGamePreferenceStore((state) => state.game)
  const enabledModes = useMatchmakingStore((state) => state.customModes)
  const vip = usePartnerBrandingStore((state) => state.vip)
  const vipLocked = vip?.customGamesVipOnly === true && !vip.active
  const close = useCustomGamesStore((state) => state.closeCreateModal)
  const createRoom = useCustomGamesStore((state) => state.createRoom)
  const ownerId = useAuthStore((state) => state.session?.player.id)
  // What this owner last saved in room settings on this device; the password is never kept.
  const [remembered] = useState(() => savedRoomSettings(ownerId))
  const error = useCustomGamesStore((state) => state.error)
  const username = useAuthStore((state) => state.session?.player.username)
  const defaultName = defaultRoomName(username ?? 'Player', t)
  const [name, setName] = useState(() => initialRoomName(remembered.name, defaultName))
  const availableModes = roomModeChoices(
    CUSTOM_GAME_MODES.filter(
      (mode) =>
        enabledModes.includes(mode) && (!preferredGame || gameForMode(mode) === preferredGame)
    ),
    maps
  )
  // In a community with this rule a Legacy 1.3 room without a bet is race to 5,
  // and the other formats need a bet. Where the community offers bets the owner
  // picks one here; elsewhere those formats cannot be chosen.
  const noBetRaceToFive = usePartnerBrandingStore(
    (state) => state.branding?.noBetCs13RaceToFive === true
  )
  const betting = useCustomGamesStore((state) => state.betting)
  const [betMinor, setBetMinor] = useState<number | null>(null)
  const [customBetText, setCustomBetText] = useState('')
  const hasBet = Boolean(betting) && betMinor !== null
  const betOnlyModes = betting
    ? []
    : availableModes.filter((choice) => needsBet(choice, noBetRaceToFive))
  const showBetRule =
    noBetRaceToFive && availableModes.some((choice) => backendMode(choice) === 'cs13_3v3')
  const [mode, setMode] = useState<RoomModeChoice>(() => {
    if (
      remembered.mode &&
      availableModes.includes(remembered.mode) &&
      !needsBet(remembered.mode, noBetRaceToFive)
    )
      return remembered.mode
    const selected = useMatchmakingStore.getState().selectedMode
    const initial =
      isCustomGameMode(selected) && availableModes.includes(selected)
        ? selected
        : (availableModes[0] ?? (preferredGame === 'cs13' ? 'cs13_3v3' : 'unrated'))
    if (initial === 'cs13_3v3' || initial === 'cs13_3v3_race30')
      return noBetRaceToFive ? 'cs13_3v3_race5' : 'cs13_3v3_race30'
    return initial
  })
  const [mapId, setMapId] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  // The owner's last settings on this device carry into the new room. Classic Mode is
  // never remembered: the owner turns it on for each room that needs it.
  const [rules, setRules] = useState<RoomRules>(() => ({
    classicMode: false,
    friendlyFire: remembered.friendlyFire,
    technicalTimeouts: remembered.technicalTimeouts,
    fadeToBlack: remembered.fadeToBlack,
    disableBreaks: remembered.disableBreaks,
    knifeRound: remembered.knifeRound,
    startingMoney: remembered.startingMoney,
    roundTimeMinutes: remembered.roundTimeMinutes,
    freezeTimeSeconds: savedFreezeTime(ownerId)
  }))
  const [submitting, setSubmitting] = useState(false)

  // Catalog refreshes must never substitute a different mode for the draft.
  const selectedMode = backendMode(mode)
  // A format that needs a bet waits for one; "No bet" is not offered for it.
  const formatNeedsBet = needsBet(mode, noBetRaceToFive)
  const needsBetChoice = formatNeedsBet && !hasBet
  const modeAvailable = availableModes.includes(mode) && !needsBetChoice
  const supportedMaps = maps.filter((map) => supportsChoice(map, mode))
  const selectedMapId =
    mapId ??
    supportedMaps.find((map) => map.id === remembered.mapId)?.id ??
    supportedMaps.find((map) => map.id === (mode === 'winter_ffa' ? 'cs_office' : 'de_dust2'))
      ?.id ??
    supportedMaps[0]?.id ??
    ''
  const allowsClassicMode = supportsClassicMode(mode)
  const mapAvailable = supportedMaps.some((map) => map.id === selectedMapId)

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (highlightBusyToast()) return
    if (onDownloadClick) return onDownloadClick()
    if (disabled || !modeAvailable || !mapAvailable || submitting) return
    setSubmitting(true)
    void createRoom({
      name: name.trim() || defaultName,
      mode: selectedMode,
      ...(roomHalfRounds(mode) ? { halfRounds: roomHalfRounds(mode) } : {}),
      mapId: selectedMapId,
      // Only the rules this mode has are sent.
      ...(rules.technicalTimeouts !== undefined
        ? { technicalTimeouts: rules.technicalTimeouts }
        : {}),
      ...(rules.fadeToBlack && selectedMode !== 'ffa' && selectedMode !== 'arena'
        ? { fadeToBlack: true }
        : {}),
      ...(rules.disableBreaks && selectedMode !== 'ffa' && selectedMode !== 'arena'
        ? { disableBreaks: true }
        : {}),
      ...(rules.knifeRound !== undefined && selectedMode !== 'ffa' && selectedMode !== 'arena'
        ? { knifeRound: rules.knifeRound }
        : {}),
      ...(rules.friendlyFire !== undefined && selectedMode !== 'arena'
        ? { friendlyFire: rules.friendlyFire }
        : {}),
      ...(rules.startingMoney != null && selectedMode !== 'ffa' && selectedMode !== 'arena'
        ? { startingMoney: rules.startingMoney }
        : {}),
      ...(rules.roundTimeMinutes != null && selectedMode !== 'ffa'
        ? { roundTimeMinutes: rules.roundTimeMinutes }
        : {}),
      ...(selectedMode !== 'ffa' && rules.freezeTimeSeconds !== null
        ? { freezeTimeSeconds: rules.freezeTimeSeconds }
        : {}),
      ...(allowsClassicMode && rules.classicMode ? { classicMode: true } : {}),
      ...(hasBet ? { betTeamStakeLocalMinor: betMinor } : {}),
      ...(password ? { password } : {})
    }).then((created) => {
      setSubmitting(false)
      if (created) {
        rememberRoomSettings(ownerId, {
          mode,
          name: roomNameToRemember(name.trim() || defaultName, defaultName),
          friendlyFire: rules.friendlyFire,
          technicalTimeouts: rules.technicalTimeouts,
          fadeToBlack: rules.fadeToBlack,
          disableBreaks: rules.disableBreaks,
          knifeRound: rules.knifeRound,
          startingMoney: rules.startingMoney,
          roundTimeMinutes: rules.roundTimeMinutes
        })
        rememberFreezeTime(ownerId, rules.freezeTimeSeconds)
        close()
      }
    })
  }

  return (
    <RoomEditorDialog
      idPrefix="create-room"
      title={t('customGames.create')}
      description={t('customGames.createDescription')}
      closeLabel={t('icafe.close')}
      busy={submitting}
      onClose={close}
      onSubmit={submit}
      name={name}
      onNameChange={setName}
      password={password}
      passwordPlaceholder={t('customRoom.optionalPassword')}
      onPasswordChange={setPassword}
      notice={
        vipLocked && (
          <p className="mx-6 mb-4 flex shrink-0 items-start gap-3 border border-amber-200/60 bg-amber-200/10 px-4 py-3 text-sm leading-relaxed text-amber-100">
            <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>{t('customRoom.vipGateTitle')}</strong> — {t('customRoom.vipGateHint')}
              {vip?.expiresAt ? (
                <>
                  {' '}
                  {t('customRoom.vipExpired', {
                    date: new Date(vip.expiresAt).toLocaleDateString()
                  })}
                </>
              ) : null}
            </span>
          </p>
        )
      }
      mode={mode}
      choices={availableModes}
      disabledChoices={betOnlyModes}
      raceToFiveIsNoBet={noBetRaceToFive}
      showBetRule={showBetRule}
      needsBetChoice={needsBetChoice}
      onModeChange={(nextMode) => {
        setMode(nextMode)
        setMapId(null)
        // Race to 5 is the no-bet format there, so choosing it drops the bet.
        if (noBetRaceToFive && nextMode === 'cs13_3v3_race5') {
          setBetMinor(null)
          setCustomBetText('')
        }
      }}
      maps={supportedMaps}
      selectedMapId={selectedMapId}
      onMapChange={setMapId}
      rules={
        <RoomRuleOptions
          mode={mode}
          rules={rules}
          disabled={submitting}
          onChange={(change) => setRules({ ...rules, ...change })}
        />
      }
      bet={
        betting && (
          <RoomBetPicker
            betting={betting}
            betMinor={betMinor}
            customBetText={customBetText}
            allowNoBet={!formatNeedsBet}
            disabled={submitting}
            hintId="create-room-bet-hint"
            className="shrink-0"
            onChange={(nextBet, nextText) => {
              setBetMinor(nextBet)
              setCustomBetText(nextText)
              // A bet cannot sit on race to 5 there: the room becomes race to 30.
              if (nextBet !== null && noBetRaceToFive && mode === 'cs13_3v3_race5')
                setMode('cs13_3v3_race30')
            }}
          />
        )
      }
      error={
        <>
          {error} {customRoomErrorOffersTopUp(error, t) && <TopUpNow />}
        </>
      }
      actions={
        <>
          <Button variant="ghost" type="button" disabled={submitting} onClick={close}>
            {t('customRoom.cancel')}
          </Button>
          <FindMatchButton
            className="h-11 min-w-36 px-4 text-sm font-semibold tracking-normal normal-case"
            aria-busy={submitting}
            type="submit"
            disabled={
              disabled ||
              (submitting && !onDownloadClick) ||
              vipLocked ||
              !modeAvailable ||
              !mapAvailable
            }
          >
            <span className="absolute left-2 flex size-4 shrink-0 items-center justify-center">
              {submitting && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
            </span>
            <span className="relative z-10">{t('customGames.create')}</span>
          </FindMatchButton>
        </>
      }
    />
  )
}
