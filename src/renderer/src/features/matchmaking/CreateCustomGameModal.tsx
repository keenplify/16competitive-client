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
import { CustomGameModePicker } from './CustomGameModePicker'
import { RoomBetPicker } from './RoomBetPicker'
import { usePartnerGamePreferenceStore } from '../settings/partner-game-preference.store'
import { gameForMode } from '../../../../shared/game-version'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { useState, type FormEvent, type JSX } from 'react'
import { LoaderCircle } from 'lucide-react'
import { ModalHeader } from '../../components/ui/ModalHeader'
import { CUSTOM_GAME_MODES, isCustomGameMode } from '../../../../shared/custom-games'
import type { MatchmakingMap } from '../../../../shared/matchmaking'
import { Button } from '../../components/ui/Button'
import { HelpTooltip } from '../../components/ui/HelpTooltip'
import { FindMatchButton } from './FindMatchButton'
import { useCustomGamesStore } from './custom-games.store'
import {
  rememberRoomSettings,
  savedFreezeTime,
  savedRoomSettings
} from './room-freeze-time-preference'
import { useAuthStore } from '../auth/auth.store'
import { useMatchmakingStore } from './matchmaking.store'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { useTranslation } from '../i18n/i18n'
import { LockKeyhole } from 'lucide-react'

interface CreateCustomGameModalProps {
  onDownloadClick?: () => void
  maps: MatchmakingMap[]
  selectedNodeId: string | null
  disabled?: boolean
}

const fieldClass =
  'h-11 w-full border border-white/15 bg-black/45 px-3 text-sm text-white outline-none transition focus:border-sky-400'

export function CreateCustomGameModal({ onDownloadClick,
  maps,
  selectedNodeId,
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
  const freezeTime = savedFreezeTime(ownerId)
  // What this owner last saved in room settings on this device; the password is never kept.
  const [remembered] = useState(() => savedRoomSettings(ownerId))
  const error = useCustomGamesStore((state) => state.error)
  const [name, setName] = useState(remembered.name ?? t('customGames.defaultName'))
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
        : availableModes[0] ?? (preferredGame === 'cs13' ? 'cs13_3v3' : 'unrated')
    if (initial === 'cs13_3v3' || initial === 'cs13_3v3_race30')
      return noBetRaceToFive ? 'cs13_3v3_race5' : 'cs13_3v3_race30'
    return initial
  })
  const [mapId, setMapId] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  // Never remembered: the owner turns Classic Mode on for each room that needs it.
  const [classicMode, setClassicMode] = useState(false)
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
      name: name.trim() || t('customGames.defaultName'),
      mode: selectedMode,
      ...(roomHalfRounds(mode) ? { halfRounds: roomHalfRounds(mode) } : {}),
      mapId: selectedMapId,
      // The owner's last settings on this device carry into the new room where the mode has them.
      ...(remembered.technicalTimeouts !== undefined
        ? { technicalTimeouts: remembered.technicalTimeouts }
        : {}),
      ...(remembered.fadeToBlack && selectedMode !== 'ffa' && selectedMode !== 'arena'
        ? { fadeToBlack: true }
        : {}),
      ...(remembered.disableBreaks && selectedMode !== 'ffa' && selectedMode !== 'arena'
        ? { disableBreaks: true }
        : {}),
      ...(remembered.friendlyFire !== undefined && selectedMode !== 'arena'
        ? { friendlyFire: remembered.friendlyFire }
        : {}),
      ...(remembered.startingMoney != null && selectedMode !== 'ffa' && selectedMode !== 'arena'
        ? { startingMoney: remembered.startingMoney }
        : {}),
      ...(remembered.roundTimeMinutes != null && selectedMode !== 'ffa'
        ? { roundTimeMinutes: remembered.roundTimeMinutes }
        : {}),
      ...(selectedMode !== 'ffa' && freezeTime !== null ? { freezeTimeSeconds: freezeTime } : {}),
      ...(allowsClassicMode && classicMode ? { classicMode: true } : {}),
      ...(hasBet ? { betTeamStakeLocalMinor: betMinor } : {}),
      ...(password ? { password } : {})
    }).then((created) => {
      setSubmitting(false)
      if (created) {
        rememberRoomSettings(ownerId, { mode })
        close()
      }
    })
  }

  return (
    <>
      <ModalDialog
        open
        vguiTitlebar={false}
        onClose={() => {
          if (!submitting) close()
        }}
        className="custom-room-dialog w-[calc(100%-2rem)] max-w-xl border border-white/20 bg-[#09090b] shadow-2xl outline-none"
        tabIndex={-1}
        labelledBy="create-custom-game-title"
        describedBy="create-custom-game-description"
      >
        <ModalHeader
          title={t('customGames.create')}
          titleId="create-custom-game-title"
          description={t('customGames.createDescription')}
          descriptionId="create-custom-game-description"
          closeLabel={t('icafe.close')}
          busy={submitting}
          onClose={close}
        />

        <form className="grid gap-4 p-6" onSubmit={submit}>
          {vipLocked && (
            <p className="flex items-start gap-3 border border-amber-200/60 bg-amber-200/10 px-4 py-3 text-sm leading-relaxed text-amber-100">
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
          )}
          <label className="grid gap-2 text-xs font-semibold tracking-wide text-neutral-300 uppercase">
            {t('customRoom.title')}
            <input
              className={fieldClass}
              value={name}
              disabled={submitting}
              maxLength={48}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
          </label>

          <div className="grid items-end gap-4 sm:grid-cols-2">
            <CustomGameModePicker
              mode={mode}
              choices={availableModes}
              disabledChoices={betOnlyModes}
              describedBy={showBetRule ? 'create-room-bet-rule' : undefined}
              raceToFiveIsNoBet={noBetRaceToFive}
              disabled={submitting || availableModes.length === 0}
              className="gap-2 tracking-wide uppercase"
              selectClassName={`${fieldClass} tracking-normal normal-case`}
              onChange={(nextMode) => {
                setMode(nextMode)
                setMapId(null)
                // Race to 5 is the no-bet format there, so choosing it drops the bet.
                if (noBetRaceToFive && nextMode === 'cs13_3v3_race5') {
                  setBetMinor(null)
                  setCustomBetText('')
                }
              }}
            />
            <label className="grid gap-2 text-xs font-semibold tracking-wide text-neutral-300 uppercase">
              {t('customRoom.map')}
              <select
                className={fieldClass}
                value={selectedMapId}
                disabled={submitting || supportedMaps.length === 0}
                onChange={(event) => setMapId(event.target.value)}
              >
                {selectedMapId && !mapAvailable && (
                  <option value={selectedMapId} disabled>
                    {selectedMapId}
                  </option>
                )}
                {supportedMaps.length === 0 && <option value="">{t('legacy.customNoMaps')}</option>}
                {supportedMaps.map((map) => (
                  <option key={map.id} value={map.id}>
                    {map.displayName}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* The space stays reserved while the rule applies, so switching modes never shifts the form. */}
          {showBetRule && (
            <p
              id="create-room-bet-rule"
              className="-mt-2 min-h-8 text-xs leading-4 text-neutral-400"
            >
              {needsBetChoice ? (
                <span className="text-amber-200">{t('customRoom.chooseBetForFormat')}</span>
              ) : backendMode(mode) === 'cs13_3v3' ? (
                t('customRoom.raceToFiveNeedsBet')
              ) : (
                ''
              )}
            </p>
          )}

          {betting && (
            <RoomBetPicker
              betting={betting}
              betMinor={betMinor}
              customBetText={customBetText}
              allowNoBet={!formatNeedsBet}
              disabled={submitting}
              hintId="create-room-bet-hint"
              onChange={(nextBet, nextText) => {
                setBetMinor(nextBet)
                setCustomBetText(nextText)
                // A bet cannot sit on race to 5 there: the room becomes race to 30.
                if (nextBet !== null && noBetRaceToFive && mode === 'cs13_3v3_race5')
                  setMode('cs13_3v3_race30')
              }}
            />
          )}

          <label className="grid gap-2 text-xs font-semibold tracking-wide text-neutral-300 uppercase">
            {t('customRoom.password')}
            <input
              className={fieldClass}
              value={password}
              disabled={submitting}
              maxLength={64}
              type="password"
              autoComplete="new-password"
              placeholder={t('customRoom.optionalPassword')}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          {/* Shown only for modes that support it. The row stays reserved, so switching modes never shifts the form. */}
          {availableModes.some(supportsClassicMode) && (
            <div className="flex min-h-6 items-center gap-2">
              {allowsClassicMode && (
                <>
                  <label className="flex min-h-6 items-center gap-2 text-sm text-neutral-200">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 rounded-none accent-sky-400"
                      checked={classicMode}
                      disabled={submitting}
                      onChange={(event) => setClassicMode(event.target.checked)}
                    />
                    {t('classic.title')}
                  </label>
                  <HelpTooltip text={t('customRoom.classicModeHint')} />
                </>
              )}
            </div>
          )}

          {!selectedNodeId && (
            <p className="text-sm text-neutral-400">{t('customGames.automaticHint')}</p>
          )}
          <p className="h-10 overflow-y-auto text-sm text-red-400" aria-live="polite">
            {error} {customRoomErrorOffersTopUp(error, t) && <TopUpNow />}
          </p>

          <footer className="mt-2 flex justify-end gap-3 border-t border-white/10 pt-5">
            <Button variant="ghost" type="button" disabled={submitting} onClick={close}>
              {t('customRoom.cancel')}
            </Button>
            <FindMatchButton
              className="h-11 min-w-36 px-4 text-sm font-semibold tracking-normal normal-case"
              aria-busy={submitting}
              type="submit"
              disabled={disabled || (submitting && !onDownloadClick) || vipLocked || !modeAvailable || !mapAvailable}
            >
              <span className="absolute left-2 flex size-4 shrink-0 items-center justify-center">
                {submitting && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
              </span>
              <span className="relative z-10">{t('customGames.create')}</span>
            </FindMatchButton>
          </footer>
        </form>
      </ModalDialog>
    </>
  )
}
