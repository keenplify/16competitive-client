import { highlightDownload, useCheckingGameFiles } from '../skins/asset-download-gate'
import { highlightBusyToast } from './highlight-busy-toast'
import { ffaPool, roomModeChoice } from './winter-ffa-label'
import { customModeName } from './custom-mode-name'
import { fundsMessage } from '../skins/funds-message'
import { gameModeFallback } from '../../../../shared/game-mode-preference'
import { usePartnerGamePreferenceStore } from '../settings/partner-game-preference.store'
import { configuredGames } from '../settings/game-availability'
import { gameForMode } from '../../../../shared/game-version'
import { roomHalfRoundsOf } from '../../../../shared/custom-games'
import { RankedWarmupNotice } from './RankedWarmupNotice'
import { verifyInstalledNativeHelper } from './native-helper-action'
import { usePartnerServersStore } from '../partner-branding/partner-servers.store'
import { usePartnerPresenceStore } from '../partner-branding/partner-presence.store'
import { PartnerServerSession } from '../partner-branding/PartnerServerSession'
import { PlayerActivity } from './PlayerActivity'
import { MatchmakingMapPool } from './MatchmakingMapPool'
import { FindMatchButton, PlayQueueActions } from './FindMatchButton'
import { SelectField } from '../../components/ui/SelectField'
import { PartnerServersPanel } from '../partner-branding/PartnerServersPanel'
import { useCommunityText } from '../partner-branding/community-copy'
import { usePartnerSessionText } from '../partner-branding/partner-session-copy'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { useEffect, useState, type JSX } from 'react'
import { createPortal } from 'react-dom'
import { useEffectiveLauncherTheme } from '../settings/use-effective-launcher-theme'
import { CircleHelp, Copy, LoaderCircle, LogOut } from 'lucide-react'
import { toast } from 'react-toastify'
import { twMerge } from 'tailwind-merge'
import {
  allowsManualMatchConnection,
  communityModeName,
  CS16_RANKED_MODES,
  getMatchmakingModeLabel,
  isCs16RankedMode
} from '../../../../shared/matchmaking'
import { Button } from '../../components/ui/Button'
import { TabList, type TabListItem } from '../../components/ui/TabList'
import { defaultPlayTabOrder, sortPlayTabs } from './play-tab-order'
import { PLAY_BOTS_TAB, botTabMode, placeLeftOfCustom } from './play-with-bots'
import { usePlayBotsTab } from './use-play-bots-tab'
import { NotificationContent } from '../../components/ui/NotificationContent'
import { useTranslation } from '../i18n/i18n'
import { useAuthStore } from '../auth/auth.store'
import { CustomGamesPanel } from './CustomGamesPanel'
import { useCustomGamesStore } from './custom-games.store'
import { customRoomErrorOffersTopUp } from './custom-room-top-up'
import { readMatchmakingPreferences } from './matchmaking-preferences'
import { usePartyStore } from '../party/party.store'
import { useGameSettingsStore } from '../settings/game-settings.store'
import { useNavigationStore } from '../navigation/navigation.store'
import { useMatchmakingStore } from './matchmaking.store'
import { OfflineQueuePrompt } from './OfflineQueuePrompt'
import { useOfflineQueuePromptStore } from './offline-queue-prompt.store'
import { TeamRoster } from './TeamRoster'
import { MatchSessionBackdrop } from './MatchSessionBackdrop'
import { InGameRoster } from './InGameRoster'
import { MatchmakingRegionSelect } from './MatchmakingRegionSelect'
import { PlayWindowStatus } from './PlayWindowStatus'
import { displayedPlayWindowNode } from './play-window-node'
import { localMapPreviews } from './map-previews'
import { isWebRuntime } from '../../web-runtime'
import { useDesktopAppUrl } from '../community/links'
import { useWebHelperPromptStore } from './web-helper-prompt.store'
import { ModeExplainerButton } from './ModeExplainerDialog'
import { useModeExplainerStore } from './mode-explainer.store'
import { useUpdaterStore } from '../updates/updater.store'
import { guardUpdateTranslations } from '../../../../shared/guard-update-translations'

const connectionLabels = {
  disconnected: 'Offline',
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  handoff: 'Connecting to match region',
  authenticating: 'Authenticating',
  ready: 'Connected'
} as const

const queueModes = ['5v5', 'unrated', 'cs13_3v3', 'ffa', 'arena', '3v3'] as const

export function PlayPage({
  friendsCollapsed = false
}: {
  friendsCollapsed?: boolean
}): JSX.Element {
  const desktopAppUrl = useDesktopAppUrl()
  const webRuntime = isWebRuntime()
  const nativeHelperReady = useWebHelperPromptStore((state) => state.nativeReady)
  const nativeCompetitiveReady = useWebHelperPromptStore((state) => state.competitiveReady)
  const helperBusy = useWebHelperPromptStore((state) => state.status === 'checking')
  const showHelperPrompt = useWebHelperPromptStore((state) => state.show)
  const hideDesktopOnlyFeatures = webRuntime && desktopAppUrl === null
  const { t, language } = useTranslation()
  const showModePreview = useModeExplainerStore((state) => state.showPreview)
  const theme = useEffectiveLauncherTheme()
  const communityText = useCommunityText()
  const sessionText = usePartnerSessionText()
  const branding = usePartnerBrandingStore((state) => state.branding)
  const player = useAuthStore((state) => state.session?.player)
  const partnerSession = usePartnerPresenceStore((state) => state.presence)
  const partnerAccountId = usePartnerPresenceStore((state) => state.accountId)
  const dismissedPartnerSession = usePartnerPresenceStore((state) => state.dismissedConnectionId)
  const hasCommunityServers = usePartnerServersStore(
    (state) =>
      state.accountId === player?.id &&
      state.rows.some((server) => !hideDesktopOnlyFeatures || server.gameVersion !== 'cs13')
  )
  const loadCommunityServers = usePartnerServersStore((state) => state.load)
  useEffect(() => {
    if (player?.id) void loadCommunityServers()
  }, [player?.id, branding, loadCommunityServers])
  const party = usePartyStore((state) => state.party)
  const botsTab = usePlayBotsTab()
  const connectionStatus = useMatchmakingStore((state) => state.connectionStatus)
  const queueStatus = useMatchmakingStore((state) => state.queueStatus)
  const checkingFiles = useCheckingGameFiles()
  const checkingForUpdates = useUpdaterStore((state) => state.status.state === 'checking')
  const preferredFfaTab = useMatchmakingStore((state) => state.ffaTab)
  const selectedMode = useMatchmakingStore((state) => state.selectedMode)
  const cs13Web = webRuntime && gameForMode(selectedMode) === 'cs13'
  const checkingHelper = cs13Web && helperBusy
  const maps = useMatchmakingStore((state) => state.maps)
  const modeOrder = useMatchmakingStore((state) => state.modeOrder)
  const mapsStatus = useMatchmakingStore((state) => state.mapsStatus)
  const selectedMapIds = useMatchmakingStore((state) => state.selectedMapIds)
  const nodes = useMatchmakingStore((state) => state.nodes)
  const selectedNodeId = useMatchmakingStore((state) => state.selectedNodeId)
  const match = useMatchmakingStore((state) => state.match)
  const acceptedPlayerIds = useMatchmakingStore((state) => state.acceptedPlayerIds)
  const countdown = useMatchmakingStore((state) => state.countdown)
  const connectionDetails = useMatchmakingStore((state) => state.connectionDetails)
  const gameExited = useMatchmakingStore((state) => state.gameExited)
  const error = useMatchmakingStore((state) => state.error)
  const loadMaps = useMatchmakingStore((state) => state.loadMaps)
  const loadRegions = useMatchmakingStore((state) => state.loadRegions)
  const selectNode = useMatchmakingStore((state) => state.selectNode)
  const selectMode = useMatchmakingStore((state) => state.selectMode)
  const selectMap = useMatchmakingStore((state) => state.selectMap)
  const joinQueue = useMatchmakingStore((state) => state.joinQueue)
  const leaveFfa = useMatchmakingStore((state) => state.leaveFfa)
  const leavingFfa = useMatchmakingStore((state) => state.leavingFfa)
  const leaveDropIn = useMatchmakingStore((state) => state.leaveDropIn)
  const leavingDropIn = useMatchmakingStore((state) => state.leavingDropIn)
  const requestOfflineQueue = useOfflineQueuePromptStore((state) => state.requestQueue)
  const checkingDiscord = useOfflineQueuePromptStore((state) => state.checking)
  const reconnectGame = useMatchmakingStore((state) => state.reconnectGame)
  const reconnectingGame = useMatchmakingStore((state) => state.reconnectingGame)
  const copyConnection = useMatchmakingStore((state) => state.copyConnection)
  const copyConnectionStatus = useMatchmakingStore((state) => state.copyConnectionStatus)
  const matchReadyAt = useMatchmakingStore((state) => state.matchReadyAt)
  const gameExecutablePath = useGameSettingsStore((state) => state.savedPath)
  const loadGameSettings = useGameSettingsStore((state) => state.load)
  const navigate = useNavigationStore((state) => state.navigate)
  const playView = useCustomGamesStore((state) => state.playView)
  const playViewManuallySelected = useCustomGamesStore((state) => state.playViewManuallySelected)
  const setPlayView = useCustomGamesStore((state) => state.setPlayView)
  const preferCommunityServers = useCustomGamesStore((state) => state.preferCommunityServers)
  const clearUnavailableCommunityServers = useCustomGamesStore(
    (state) => state.clearUnavailableCommunityServers
  )
  useEffect(() => {
    // The play tab, selected mode and selected maps persist across reloads.
    const savedView = readMatchmakingPreferences(player?.id).playView
    if (savedView && !playViewManuallySelected) setPlayView(savedView)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player?.id])
  useEffect(() => {
    if (playView === 'partner' && !hasCommunityServers) clearUnavailableCommunityServers()
  }, [playView, hasCommunityServers, clearUnavailableCommunityServers])
  useEffect(() => {
    if (hasCommunityServers && !playViewManuallySelected && queueStatus === 'idle')
      preferCommunityServers()
  }, [hasCommunityServers, playViewManuallySelected, queueStatus, preferCommunityServers])
  const currentCustomRoom = useCustomGamesStore((state) => state.currentRoom)
  const moveCustomRoom = useCustomGamesStore((state) => state.moveServer)
  const movingCustomRoom = useCustomGamesStore((state) => state.movingServer)
  const leaveCustomRoom = useCustomGamesStore((state) => state.leaveRoom)
  const restoreCustomRoom = useCustomGamesStore((state) => state.restoreRoom)
  const customRoomError = useCustomGamesStore((state) => state.error)
  const [clockNow, setClockNow] = useState(Date.now)
  const [leavingCustomMatch, setLeavingCustomMatch] = useState(false)
  const partyRequiresWeb =
    (webRuntime && !nativeCompetitiveReady) ||
    Boolean(party?.members.some(({ clientMode }) => clientMode !== 'desktop'))
  const preferredGame = usePartnerGamePreferenceStore((state) => state.game)
  const isSearching = queueStatus === 'queued' || queueStatus === 'leaving'

  useEffect(() => {
    if (mapsStatus !== 'ready' || queueStatus !== 'idle') return
    const modeAvailable = (mode: (typeof queueModes)[number]): boolean =>
      (!preferredGame || gameForMode(mode) === preferredGame) &&
      maps.some((map) =>
        partyRequiresWeb && gameForMode(mode) !== 'cs13'
          ? map.webModes.includes(mode)
          : map.supportedModes.includes(mode)
      )
    if (queueModes.some((mode) => mode === selectedMode && modeAvailable(mode))) return
    const fallback = gameModeFallback(queueModes, queueModes.filter(modeAvailable), preferredGame)
    if (fallback && fallback !== selectedMode) selectMode(fallback)
  }, [maps, mapsStatus, partyRequiresWeb, preferredGame, queueStatus, selectedMode, selectMode])

  useEffect(() => {
    if (!match?.hostApiUrl) return
    const host = match.hostApiUrl
    // The active match screen bypasses CustomGamesPanel after a restart.
    // Restore room membership from the match host, independently of room listing.
    void restoreCustomRoom(host)
    const timer = window.setInterval(() => void restoreCustomRoom(host), 10_000)
    return () => window.clearInterval(timer)
  }, [match?.matchId, match?.hostApiUrl, restoreCustomRoom])

  useEffect(() => {
    void loadMaps()
    const timer = window.setInterval(() => void loadMaps(), 30_000)
    return () => window.clearInterval(timer)
  }, [loadMaps])

  useEffect(() => {
    void loadRegions()
    const timer = window.setInterval(() => void loadRegions(), 15_000)
    return () => window.clearInterval(timer)
  }, [loadRegions])

  useEffect(() => {
    void loadGameSettings()
  }, [loadGameSettings])

  useEffect(() => {
    if (error) toast.error(error)
  }, [error])

  useEffect(() => {
    if (!customRoomError) return
    const content = customRoomErrorOffersTopUp(customRoomError, t) ? (
      fundsMessage(customRoomError)
    ) : (
      <NotificationContent title={t('customGames.errorTitle')} message={customRoomError} />
    )
    // An action that failed with its own toast keeps that one toast; it is redrawn here
    // so the same error never shows twice.
    const shown = useCustomGamesStore.getState().errorToast
    if (shown !== null && toast.isActive(shown))
      toast.update(shown, {
        render: content,
        type: 'error',
        isLoading: false,
        autoClose: 5000,
        closeButton: true
      })
    else toast.error(content)
  }, [customRoomError, t])

  useEffect(() => {
    if (queueStatus !== 'server_ready' || !matchReadyAt) return
    const timer = window.setInterval(() => setClockNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [queueStatus, matchReadyAt])

  const handleReconnect = async (): Promise<void> => {
    // Revalidate through the main process: a saved path can become stale if the
    // player deletes or moves their Counter-Strike installation while the app is open.
    const game = gameForMode(match?.mode)
    if (!webRuntime && !(await configuredGames()).includes(game)) {
      toast.error(t('gameSetup.required'))
      navigate('settings')
      return
    }

    await reconnectGame()
  }

  const handleLeaveCustomMatch = async (): Promise<void> => {
    if (!match || leavingCustomMatch) return
    setLeavingCustomMatch(true)
    try {
      await leaveCustomRoom(match)
    } finally {
      setLeavingCustomMatch(false)
    }
  }

  const beginQueue = (): void => {
    const currentMode = useMatchmakingStore.getState().selectedMode
    const game = usePartnerGamePreferenceStore.getState().game
    if (game && gameForMode(currentMode) !== game) return
    // On the Play with Bots tab the search asks for a bot match once it is active.
    if (botsTab.active) botsTab.armSearch()
    if (isCs16RankedMode(currentMode) && player) void requestOfflineQueue(player.id)
    else void joinQueue()
  }

  const handleFindMatch = async (): Promise<void> => {
    if (highlightBusyToast()) return
    if (checkingFiles) return highlightDownload()
    if (checkingForUpdates || queueStatus === 'joining') return
    if (useMatchmakingStore.getState().showReadyWarning()) return
    if (!isConnected) {
      toast.error('Connect to matchmaking before searching.')
      return
    }
    if (mapsStatus !== 'ready') {
      toast.info('Maps are still loading. Try again shortly.')
      return
    }
    if (!hasSelectedMaps) {
      toast.error('Select at least one map to find a match.')
      return
    }
    if (!webRuntime && !gameExecutablePath) {
      toast.error('Choose and save your Counter-Strike folder in Settings first.')
      return
    }
    if (!cs13Web && partyRequiresWeb && !modeAllowsWeb) {
      toast.error(
        'This game mode is not available for Web Play. Choose another mode or use a desktop-only party.'
      )
      return
    }
    if (cs13Web) {
      const accountId = player?.id
      showHelperPrompt()
      const helperReady = await verifyInstalledNativeHelper()
      // A completed check must not queue a player who signed out or navigated away.
      if (
        useAuthStore.getState().session?.player.id !== accountId ||
        useNavigationStore.getState().page !== 'play'
      )
        return
      if (!helperReady || useMatchmakingStore.getState().queueStatus !== 'idle') return
    }
    beginQueue()
  }

  if (!player) return <main className="min-h-screen bg-neutral-950" />

  const isLeader = !party || party.leaderId === player.id
  const modeAllowsWeb = maps.some((map) => map.webModes.includes(selectedMode))
  const desktopOnlyMode = !cs13Web && partyRequiresWeb && !modeAllowsWeb
  const isConnected = connectionStatus === 'ready'
  // The partner community decides the mode order; unlisted modes keep the
  // default catalog order behind the chosen ones.
  const orderedQueueModes = [...queueModes]
    .filter((mode) => !preferredGame || gameForMode(mode) === preferredGame)
    .sort((left, right) => {
      const leftIndex = modeOrder.indexOf(left)
      const rightIndex = modeOrder.indexOf(right)
      if (leftIndex >= 0 && rightIndex >= 0) return leftIndex - rightIndex
      if (leftIndex >= 0) return -1
      if (rightIndex >= 0) return 1
      return queueModes.indexOf(left) - queueModes.indexOf(right)
    })
  const visibleQueueModes =
    mapsStatus === 'ready'
      ? orderedQueueModes.filter((mode) =>
          maps.some((map) =>
            partyRequiresWeb && gameForMode(mode) !== 'cs13'
              ? map.webModes.includes(mode)
              : map.supportedModes.includes(mode)
          )
        )
      : hideDesktopOnlyFeatures
        ? []
        : orderedQueueModes.filter((mode) => mode !== 'cs13_3v3')
  // The Competitive tab holds every CS 1.6 ranked mode the server offers,
  // 5v5 first; it opens on 5v5 when enabled, otherwise 3v3.
  const competitiveModes = CS16_RANKED_MODES.filter((mode) => visibleQueueModes.includes(mode))
  const competitiveMode =
    isCs16RankedMode(selectedMode) && competitiveModes.includes(selectedMode)
      ? selectedMode
      : (competitiveModes[0] ?? '5v5')
  const showCompetitive =
    mapsStatus === 'ready'
      ? competitiveModes.length > 0
      : preferredGame !== 'cs13' && (!hideDesktopOnlyFeatures || competitiveModes.length > 0)
  const competitiveModeName = communityModeName(competitiveMode) ?? competitiveMode
  const copyWaitSeconds = matchReadyAt
    ? Math.max(0, Math.ceil((matchReadyAt + 10_000 - clockNow) / 1_000))
    : 10
  const retryWindowOpen = copyWaitSeconds === 0
  const customMatch =
    !!match && (match.isCustomRoom === true || currentCustomRoom?.matchId === match.matchId)
  const activeRoom =
    match && currentCustomRoom?.matchId === match.matchId ? currentCustomRoom : null
  const activeModeLabel = activeRoom
    ? customModeName(
        roomModeChoice(activeRoom.mode, activeRoom.mapId, roomHalfRoundsOf(activeRoom)),
        t,
        [],
        activeRoom.noBetRaceToFive === true
      )
    : match?.mode === 'ffa'
      ? customModeName(ffaPool(match.mapId), t)
      : match && getMatchmakingModeLabel(match.mode)
  const legacyCustomWeb = webRuntime && customMatch && gameForMode(match.mode) === 'cs13'
  const leaveCustomMatchControl = (
    <div className="mt-1 border-t border-white/10 pt-3 text-center">
      <Button
        className="w-full gap-2 border-red-400/35 text-red-200 hover:border-red-300/60 hover:bg-red-500/10"
        variant="secondary"
        disabled={leavingCustomMatch}
        onClick={() => void handleLeaveCustomMatch()}
      >
        <LogOut className="size-4" aria-hidden="true" />
        {leavingCustomMatch ? 'Leaving custom match…' : 'Leave custom match'}
      </Button>
      <p className="mt-2 text-xs text-neutral-500">
        Leaving awards no operation points or daily quest progress.
      </p>
    </div>
  )
  const copyAvailable =
    legacyCustomWeb ||
    retryWindowOpen ||
    (webRuntime && !nativeHelperReady && !!match && gameForMode(match.mode) === 'cs16')
  const manualConnectionAllowed =
    allowsManualMatchConnection(match?.mode, legacyCustomWeb) ||
    (isCs16RankedMode(match?.mode) && maps.some((map) => map.webModes.includes(match.mode)))
  const webLaunchAllowed = manualConnectionAllowed || nativeCompetitiveReady
  const activeFfaTab =
    selectedMode === 'ffa' && selectedMapIds.length ? ffaPool(selectedMapIds[0]) : preferredFfaTab
  const availableMaps = maps.filter(
    (map) =>
      (selectedMode !== 'ffa' || ffaPool(map.id) === activeFfaTab) &&
      map.supportedModes.includes(selectedMode) &&
      (cs13Web || !partyRequiresWeb || map.webModes.includes(selectedMode))
  )
  const hasSelectedMaps = selectedMapIds.length > 0
  const visiblePlayView = playView === 'partner' && !hasCommunityServers ? 'matchmaking' : playView
  const noncompetitiveModes = visibleQueueModes.filter(
    (mode) =>
      !isCs16RankedMode(mode) &&
      mode !== 'arena' &&
      mode !== 'cs13_3v3' &&
      maps.some(
        (map) =>
          map.supportedModes.includes(mode) &&
          (gameForMode(mode) === 'cs13' || !partyRequiresWeb || map.webModes.includes(mode))
      )
  )
  const cs13Modes = visibleQueueModes.filter(
    (mode) =>
      mode === 'cs13_3v3' &&
      maps.some(
        (map) =>
          map.supportedModes.includes(mode) &&
          (gameForMode(mode) === 'cs13' || !partyRequiresWeb || map.webModes.includes(mode))
      )
  )
  const ffaTabModes = noncompetitiveModes.filter((mode) => mode !== 'arena')
  const arenaModeName = t('customRoom.mode.arena')
  // Play with Bots searches in the ranked modes of either game; FFA and Arena have no bot match.
  const botModes = [...competitiveModes, ...cs13Modes]
  const showBotsTab = botsTab.shown && botModes.length > 0
  // Both games can carry the same community name, so the game is added when two labels match.
  const botModeLabel = (mode: (typeof botModes)[number]): string => {
    const label = getMatchmakingModeLabel(mode)
    return botModes.some((other) => other !== mode && getMatchmakingModeLabel(other) === label)
      ? `${label} (${gameForMode(mode) === 'cs13' ? 'CS 1.3' : 'CS 1.6'})`
      : label
  }
  const botsTabOpen = showBotsTab && botsTab.active
  const activePlayTab =
    visiblePlayView !== 'matchmaking'
      ? visiblePlayView
      : botsTabOpen
        ? PLAY_BOTS_TAB
        : !isCs16RankedMode(selectedMode)
          ? selectedMode === 'arena'
            ? 'arena'
            : selectedMode === 'cs13_3v3' || selectedMode === 'cs13_1v1'
              ? 'cs13'
              : activeFfaTab
          : 'competitive'
  const legacyFirst = branding?.partnerId === '583704ab-6fc5-4b58-8fc2-d91cf1d7c051'
  const cs13Mode = cs13Modes[0]
  const cs13ModeName = getMatchmakingModeLabel('cs13_3v3')
  const legacyTabs = cs13Mode
    ? [
        {
          value: 'cs13',
          label: t('play.competitiveMode', { mode: cs13ModeName }),
          help: {
            label: `${t('modeExplainer.title')} (${cs13ModeName})`,
            onClick: () => showModePreview(cs13Mode)
          },
          disabled: (isSearching && activePlayTab !== 'cs13') || (!isSearching && !isLeader)
        }
      ]
    : []
  const rawPlayTabs: TabListItem<string>[] = [
    ...(hasCommunityServers
      ? [
          {
            value: 'partner' as const,
            label: communityText('servers'),
            disabled: isSearching
          }
        ]
      : []),
    ...(showCompetitive
      ? [
          {
            value: 'competitive',
            label: t('play.competitiveMode', { mode: competitiveModeName }),
            help: {
              label: `${t('modeExplainer.title')} (${competitiveModeName})`,
              onClick: () => showModePreview(competitiveMode)
            },
            disabled:
              (isSearching && (botsTabOpen || !isCs16RankedMode(selectedMode))) ||
              (!isSearching && !isLeader)
          }
        ]
      : []),
    ...(['winter_ffa', 'ffa'] as const)
      .filter(
        (pool) =>
          ffaTabModes.includes('ffa') &&
          maps.some(
            (map) =>
              ffaPool(map.id) === pool &&
              (partyRequiresWeb ? map.webModes : map.supportedModes).includes('ffa')
          )
      )
      .map((pool) => {
        const label = customModeName(pool, t)
        return {
          value: pool,
          label,
          help: {
            label: `${t('modeExplainer.title')} (${label})`,
            onClick: () => showModePreview('ffa', { winter: pool === 'winter_ffa' })
          },
          disabled: (isSearching && activePlayTab !== pool) || (!isSearching && !isLeader)
        }
      }),
    ...(noncompetitiveModes.includes('arena')
      ? [
          {
            value: 'arena',
            label: arenaModeName,
            help: {
              label: `${t('modeExplainer.title')} (${arenaModeName})`,
              onClick: () => showModePreview('arena')
            },
            disabled: (isSearching && selectedMode !== 'arena') || (!isSearching && !isLeader)
          }
        ]
      : []),
    ...legacyTabs,
    { value: 'custom', label: t('play.customGame') }
  ]
  const defaultTabOrder = defaultPlayTabOrder({ legacyFirst, modeOrder })
  // The community's mode order (set in admin) decides the tab order; players cannot change it.
  const sortedPlayTabs = sortPlayTabs(rawPlayTabs, defaultTabOrder)
  // Communities that ask for it get Play with Bots left of Custom Game.
  const playTabs = showBotsTab
    ? placeLeftOfCustom<TabListItem<string>>(sortedPlayTabs, {
        value: PLAY_BOTS_TAB,
        label: t('activity.playBots'),
        title: t('activity.playBotsHint'),
        disabled: (isSearching && !botsTabOpen) || (!isSearching && !isLeader)
      })
    : sortedPlayTabs
  const matchMapPreview = match
    ? maps.find((map) => map.id === match.mapId)?.previewUrl || localMapPreviews[match.mapId]
    : null

  if (
    player &&
    partnerAccountId === player.id &&
    partnerSession &&
    dismissedPartnerSession !== partnerSession.connectionId &&
    !['countdown', 'starting_server', 'server_ready'].includes(queueStatus)
  ) {
    return <PartnerServerSession presence={partnerSession} currentPlayerId={player.id} />
  }

  if (
    (match && (queueStatus === 'countdown' || queueStatus === 'starting_server')) ||
    (queueStatus === 'server_ready' && connectionDetails)
  ) {
    const fullscreenCountdown = queueStatus !== 'server_ready' && theme !== 'vgui2'
    const session = (
      <main
        data-match-session={queueStatus}
        className={twMerge(
          'relative flex h-full min-h-0 flex-col items-center overflow-y-auto bg-transparent px-5 py-5 text-white sm:px-10 sm:py-10',
          fullscreenCountdown && 'fixed inset-0 z-50 bg-neutral-950'
        )}
      >
        {queueStatus === 'server_ready' && (
          <MatchSessionBackdrop
            previewUrl={matchMapPreview}
            fallbackPreviewUrl={match ? localMapPreviews[match.mapId] : undefined}
          />
        )}
        <div
          className={twMerge(
            'relative z-10 my-auto w-full max-w-5xl shrink-0',
            queueStatus !== 'server_ready' &&
              !fullscreenCountdown &&
              'border border-white/15 bg-neutral-950 p-5 sm:p-8'
          )}
        >
          <div className={twMerge('text-center', queueStatus !== 'server_ready' && 'min-h-56')}>
            <p className="text-xs font-bold tracking-[0.22em] text-amber-400 uppercase">
              {match?.warmupPhase === 'WARMUP'
                ? t('rankedWarmup.title')
                : match?.ratingMultiplier === 0.5
                  ? t('rankedWarmup.botMatch')
                  : queueStatus === 'countdown' || queueStatus === 'starting_server'
                    ? 'All players ready'
                    : 'In game'}
            </p>
            <h1 className="mt-2 flex items-center justify-center gap-2 text-3xl font-semibold">
              <span>
                {match
                  ? `${maps.find((map) => map.id === match.mapId)?.displayName ?? match.mapId} · ${activeModeLabel}`
                  : 'Match in progress'}
              </span>
              {match && <ModeExplainerButton matchId={match.matchId} mode={match.mode} />}
            </h1>
            <RankedWarmupNotice
              className="mt-2"
              phase={match?.warmupPhase}
              ratingMultiplier={match?.ratingMultiplier}
              readyCommand={match?.readyCommand}
            />
            {(queueStatus === 'countdown' || queueStatus === 'starting_server') && (
              <>
                <p className="mt-4 text-7xl font-black tabular-nums text-sky-300">
                  {countdown === 0
                    ? [0, 1, 2].map((dot) => (
                        <span
                          key={dot}
                          aria-hidden="true"
                          className="motion-safe:animate-pulse"
                          style={{ animationDelay: `-${(2 - dot) * 250}ms` }}
                        >
                          .
                        </span>
                      ))
                    : (countdown ?? 5)}
                </p>
                <p className="mt-2 text-sm text-neutral-400">Game server starting</p>
              </>
            )}
          </div>

          {queueStatus === 'server_ready' && match ? (
            <InGameRoster
              className="mt-6"
              matchId={match.matchId}
              teams={match.teams}
              currentPlayerId={player.id}
              freeForAll={match.mode === 'ffa'}
            />
          ) : match ? (
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              <TeamRoster
                name="Team A"
                players={match.teams.teamA}
                readyPlayerIds={acceptedPlayerIds}
              />
              <TeamRoster
                name="Team B"
                players={match.teams.teamB}
                readyPlayerIds={acceptedPlayerIds}
              />
            </div>
          ) : (
            <p className="mt-8 text-center text-sm text-neutral-400" role="status">
              Loading match roster…
            </p>
          )}

          {queueStatus === 'server_ready' && connectionDetails && (
            <div className="mx-auto mt-6 flex w-full max-w-sm flex-col gap-3">
              {(match?.mode === 'ffa' || match?.mode === 'arena') &&
                currentCustomRoom?.matchId !== match.matchId && (
                  <Button
                    className="w-full gap-2"
                    variant="secondary"
                    disabled={leavingFfa}
                    onClick={() => void leaveFfa()}
                  >
                    {leavingFfa ? (
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <LogOut className="size-4" aria-hidden="true" />
                    )}
                    {t('ffa.leave')}
                  </Button>
                )}
              {/* A drop-in game can be left while it is still in warmup; the button
                  goes away once the match is live. */}
              {match?.dropIn && match.warmupPhase === 'WARMUP' && (
                <Button
                  className="w-full gap-2"
                  variant="secondary"
                  disabled={leavingDropIn}
                  aria-busy={leavingDropIn}
                  onClick={() => void leaveDropIn()}
                >
                  {leavingDropIn ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogOut className="size-4" aria-hidden="true" />
                  )}
                  {t('dropIn.leave')}
                </Button>
              )}
              {(!legacyCustomWeb || nativeHelperReady) &&
                (!hideDesktopOnlyFeatures || webLaunchAllowed) && (
                  <FindMatchButton
                    className="h-11 w-full min-w-0 px-4 text-sm font-semibold tracking-normal normal-case"
                    disabled={
                      reconnectingGame ||
                      (webRuntime
                        ? !webLaunchAllowed || !retryWindowOpen
                        : !gameExited || !retryWindowOpen)
                    }
                    aria-busy={reconnectingGame}
                    onClick={() => void handleReconnect()}
                  >
                    {reconnectingGame && (
                      <LoaderCircle
                        className="absolute left-2 size-4 animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">
                      {webRuntime
                        ? webLaunchAllowed
                          ? sessionText('launch')
                          : 'Use desktop launcher for ranked'
                        : gameExited
                          ? retryWindowOpen
                            ? 'Reconnect to match'
                            : `Reconnect in ${copyWaitSeconds}s`
                          : 'Counter-Strike is launching…'}
                    </span>
                  </FindMatchButton>
                )}
              {manualConnectionAllowed && (
                <div className="flex items-center gap-2">
                  <Button
                    className="w-full gap-2 "
                    disabled={copyConnectionStatus === 'copying' || !copyAvailable}
                    variant="secondary"
                    onClick={() => void copyConnection()}
                  >
                    <Copy className="size-4" aria-hidden="true" />
                    {!copyAvailable
                      ? `Copy connection in ${copyWaitSeconds}s`
                      : copyConnectionStatus === 'copying'
                        ? 'Activating connection…'
                        : copyConnectionStatus === 'copied'
                          ? 'Copied — copy again'
                          : 'Copy connection'}
                  </Button>
                  <span className="group/backup relative flex shrink-0">
                    <button
                      type="button"
                      className="p-2 text-neutral-400 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-300"
                      aria-label="Connection backup details"
                      aria-describedby="connection-backup-tooltip"
                    >
                      <CircleHelp className="size-4" aria-hidden="true" />
                    </button>
                    <span
                      id="connection-backup-tooltip"
                      role="tooltip"
                      className="pointer-events-none absolute right-0 bottom-[calc(100%+8px)] z-50 w-64   border border-white/15 bg-neutral-950/95 px-3 py-2 text-left text-xs leading-5 text-neutral-200 opacity-0 shadow-2xl transition group-hover/backup:opacity-100 group-focus-within/backup:opacity-100"
                    >
                      Backup: paste the copied command into the Counter-Strike console. Launcher
                      voice and managed skin/audio may need the normal launch flow.
                    </span>
                  </span>
                </div>
              )}
              {webRuntime && !legacyCustomWeb && manualConnectionAllowed && (
                <p className="text-xs leading-5 text-neutral-300">
                  {t('webHelper.steamLaunchHint')}
                </p>
              )}
              {customMatch && leaveCustomMatchControl}
            </div>
          )}
          {/* A custom room ends only when its members leave it, so leaving is offered in every
              state of the match, including while its server is still starting. */}
          {customMatch && !(queueStatus === 'server_ready' && connectionDetails) && (
            <div className="mx-auto mt-6 w-full max-w-sm">{leaveCustomMatchControl}</div>
          )}
        </div>
      </main>
    )
    return fullscreenCountdown ? createPortal(session, document.body) : session
  }

  return (
    <main
      data-custom-game-room={visiblePlayView === 'custom' && currentCustomRoom ? '' : undefined}
      data-custom-game-browser={visiblePlayView === 'custom' && !currentCustomRoom ? '' : undefined}
      className={twMerge(
        'play-page relative flex h-full min-h-0 flex-col overflow-hidden p-3 text-white sm:p-4',
        visiblePlayView !== 'custom' && 'pb-20 sm:pb-20'
      )}
    >
      <div className="mx-auto flex h-full min-h-0 w-full max-w-7xl flex-col">
        <header className="flex shrink-0 flex-col gap-2 md:flex-row md:items-end md:gap-4">
          <div className="flex min-w-0 flex-1 items-end gap-1">
            <TabList
              className="min-w-0 flex-1"
              ariaLabel={communityText('playModes')}
              value={activePlayTab}
              items={playTabs}
              onChange={(view) => {
                if (view === 'custom' || view === 'partner') {
                  setPlayView(view)
                  return
                }
                setPlayView('matchmaking')
                if (view === PLAY_BOTS_TAB) {
                  // Opening the tab only shows its map pool; Find a Game starts the search.
                  if (isSearching) return
                  const mode = botTabMode(selectedMode, botModes)
                  if (mode && mode !== selectedMode) selectMode(mode)
                  botsTab.open()
                  return
                }
                if (!isSearching) {
                  botsTab.close()
                  if (view === 'competitive') selectMode(competitiveMode)
                  else if (view === 'arena') selectMode('arena')
                  else if (view === 'cs13') {
                    if (cs13Mode) selectMode(cs13Mode)
                  } else if (view === 'ffa' || view === 'winter_ffa') selectMode('ffa', view)
                }
              }}
            />
          </div>
          {visiblePlayView !== 'partner' && (
            <div className="flex max-w-full shrink-0 items-center gap-3 self-end">
              <div className="flex flex-col items-end gap-0.5 text-xs text-neutral-200">
                <label className="font-semibold tracking-wide uppercase" htmlFor="play-region">
                  {visiblePlayView === 'custom' ? 'Server' : 'Preferred region'}
                </label>
                <span className="flex items-center gap-2">
                  <span
                    className={twMerge(
                      'size-2 rounded-full bg-neutral-600',
                      isConnected && 'bg-emerald-400'
                    )}
                    aria-hidden="true"
                  />
                  {connectionLabels[connectionStatus]}
                </span>
              </div>
              <div className="w-56 max-w-full">
                <MatchmakingRegionSelect
                  id="play-region"
                  ariaLabel={
                    visiblePlayView === 'custom'
                      ? 'Custom game server'
                      : 'Preferred matchmaking region'
                  }
                  nodes={nodes}
                  selectedNodeId={
                    visiblePlayView === 'custom'
                      ? (currentCustomRoom?.hostNodeId ?? selectedNodeId)
                      : selectedNodeId
                  }
                  allowAutomatic={visiblePlayView !== 'custom' || !currentCustomRoom}
                  disabled={
                    visiblePlayView === 'matchmaking'
                      ? isSearching
                      : movingCustomRoom ||
                        Boolean(
                          currentCustomRoom &&
                          (currentCustomRoom.ownerId !== player?.id ||
                            currentCustomRoom.state !== 'WAITING')
                        )
                  }
                  showHint={false}
                  onChange={(nodeId) => {
                    if (visiblePlayView === 'custom' && currentCustomRoom) {
                      if (nodeId && nodeId !== currentCustomRoom.hostNodeId)
                        void moveCustomRoom(nodeId)
                    } else {
                      void selectNode(nodeId)
                    }
                  }}
                />
              </div>
            </div>
          )}
        </header>

        {visiblePlayView === 'partner' ? (
          <PartnerServersPanel
            disabled={
              queueStatus !== 'idle' &&
              !(queueStatus === 'queued' && isCs16RankedMode(selectedMode))
            }
          />
        ) : visiblePlayView === 'matchmaking' ? (
          <div className="flex min-h-0 flex-1 flex-col gap-3 pt-3">
            {botsTabOpen && botModes.length > 1 && (
              <div className="w-64 max-w-full shrink-0">
                <SelectField
                  label={t('warmup.mode')}
                  value={selectedMode}
                  disabled={isSearching || !isLeader}
                  onChange={(event) => {
                    const mode = botModes.find((mode) => mode === event.target.value)
                    if (mode) selectMode(mode)
                  }}
                >
                  {botModes.map((mode) => (
                    <option key={mode} value={mode}>
                      {botModeLabel(mode)}
                    </option>
                  ))}
                </SelectField>
              </div>
            )}
            {!botsTabOpen && isCs16RankedMode(selectedMode) && competitiveModes.length > 1 && (
              <div className="w-64 max-w-full shrink-0">
                <SelectField
                  label={t('warmup.mode')}
                  value={selectedMode}
                  disabled={isSearching || !isLeader}
                  onChange={(event) => {
                    const mode = competitiveModes.find((mode) => mode === event.target.value)
                    if (mode) selectMode(mode)
                  }}
                >
                  {competitiveModes.map((mode) => (
                    <option key={mode} value={mode}>
                      {getMatchmakingModeLabel(mode)}
                    </option>
                  ))}
                </SelectField>
              </div>
            )}
            {!isCs16RankedMode(selectedMode) &&
              selectedMode !== 'arena' &&
              selectedMode !== 'cs13_3v3' &&
              selectedMode !== 'cs13_1v1' &&
              ffaTabModes.length > 1 && (
                <div className="w-64 max-w-full shrink-0">
                  <SelectField
                    label={t('warmup.mode')}
                    value={selectedMode}
                    disabled={isSearching || !isLeader}
                    onChange={(event) => {
                      const mode = ffaTabModes.find((mode) => mode === event.target.value)
                      if (mode) selectMode(mode)
                    }}
                  >
                    {ffaTabModes.map((mode) => (
                      <option key={mode} value={mode}>
                        {getMatchmakingModeLabel(mode)}
                      </option>
                    ))}
                  </SelectField>
                </div>
              )}
            {!botsTabOpen &&
              cs13Modes.length > 1 &&
              (selectedMode === 'cs13_3v3' || selectedMode === 'cs13_1v1') && (
                <div className="w-64 max-w-full shrink-0">
                  <SelectField
                    label={t('warmup.mode')}
                    value={selectedMode}
                    disabled={isSearching || !isLeader}
                    onChange={(event) => {
                      const mode = cs13Modes.find((mode) => mode === event.target.value)
                      if (mode) selectMode(mode)
                    }}
                  >
                    {cs13Modes.map((mode) => (
                      <option key={mode} value={mode}>
                        {getMatchmakingModeLabel(mode)}
                      </option>
                    ))}
                  </SelectField>
                </div>
              )}
            <section className="flex min-h-0 flex-1 flex-col" aria-label="Map selection">
              <div
                className={twMerge(
                  'mb-2 flex shrink-0 items-center justify-between gap-3',
                  mapsStatus === 'ready' && !desktopOnlyMode && availableMaps.length > 0 && 'hidden'
                )}
              >
                <p className="text-[10px] font-bold tracking-[0.18em] text-sky-300 uppercase">
                  Map pool
                </p>
                <p className="text-xs text-neutral-200">
                  {desktopOnlyMode && !hideDesktopOnlyFeatures
                    ? 'Desktop only'
                    : `${selectedMapIds.length} / ${availableMaps.length} selected`}
                </p>
              </div>
              {mapsStatus === 'ready' && desktopOnlyMode && !hideDesktopOnlyFeatures ? (
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center border border-amber-400/25 bg-neutral-950/70 px-5 py-8 text-center">
                  <p className="text-xs font-bold tracking-[0.18em] text-amber-300 uppercase">
                    Desktop client required
                  </p>
                  <h2 className="mt-2 text-xl font-semibold text-white">
                    {getMatchmakingModeLabel(selectedMode)}
                  </h2>
                  <p className="mt-2 max-w-lg text-sm text-neutral-300">
                    1.6 Competitive by Papamo reserves this mode for desktop players. Everyone in
                    your party must use the desktop client before the leader can queue.
                  </p>
                  {desktopAppUrl && (
                    <a
                      href={desktopAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-5 inline-flex h-10 items-center justify-center border border-sky-300/40 px-5 text-sm font-semibold text-sky-200 transition hover:bg-sky-300/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
                    >
                      Get the desktop client
                    </a>
                  )}
                </div>
              ) : mapsStatus === 'ready' && availableMaps.length > 0 ? (
                <MatchmakingMapPool
                  maps={availableMaps}
                  selectedMapIds={selectedMapIds}
                  disabled={isSearching || !isLeader}
                  onSelect={selectMap}
                />
              ) : (
                <div className="flex min-h-0 flex-1 items-center justify-center border border-white/10 bg-neutral-950/70 px-4 text-center text-sm text-neutral-300">
                  {mapsStatus === 'loading'
                    ? 'Loading maps…'
                    : mapsStatus === 'error'
                      ? 'Maps could not be loaded.'
                      : desktopOnlyMode
                        ? 'This mode is unavailable for Web Play or mixed parties.'
                        : `${getMatchmakingModeLabel(selectedMode)} maps are temporarily unavailable.`}
                </div>
              )}
            </section>

            <PlayWindowStatus
              playWindow={displayedPlayWindowNode(nodes, selectedNodeId)?.playWindow}
              visible
              className="w-full max-w-2xl shrink-0 bg-neutral-950/80 px-2 py-1 shadow-lg backdrop-blur-sm max-sm:mb-14"
            />

            <PlayQueueActions friendsCollapsed={friendsCollapsed}>
              <div className="hidden shrink-0 items-center gap-2 text-right text-xs text-neutral-200 drop-shadow-[0_2px_3px_black] sm:flex">
                <span>
                  {isLeader ? `${selectedMapIds.length} maps selected` : 'Waiting for party leader'}
                </span>
                <span aria-hidden="true">•</span>
                <PlayerActivity />
              </div>
              <FindMatchButton
                data-audio-sfx="findMatch"
                data-idle-hint-target="find-match"
                disabled={
                  !isLeader ||
                  isSearching ||
                  queueStatus === 'joining' ||
                  checkingForUpdates ||
                  checkingDiscord ||
                  desktopOnlyMode
                }
                aria-busy={
                  checkingFiles ||
                  checkingForUpdates ||
                  queueStatus === 'joining' ||
                  checkingDiscord ||
                  (webRuntime && checkingHelper)
                }
                aria-label={
                  checkingForUpdates
                    ? guardUpdateTranslations[language].checking
                    : queueStatus === 'joining'
                      ? t('play.joining')
                      : checkingDiscord
                        ? t('queue.discord.checking')
                        : webRuntime && checkingHelper
                          ? t('webHelper.checking')
                          : undefined
                }
                onClick={() => void handleFindMatch()}
              >
                {(checkingFiles || checkingForUpdates ||
                  queueStatus === 'joining' ||
                  checkingDiscord ||
                  (webRuntime && checkingHelper)) && (
                  <LoaderCircle
                    className="absolute left-2 size-4 animate-spin text-lime-400"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">
                  {checkingFiles ? t('assets.sync.checking') : isSearching
                    ? t('play.searching')
                    : queueStatus === 'joining' && !checkingForUpdates
                      ? t('play.joining')
                      : isLeader
                        ? t('warmup.join')
                        : t('play.waitingForLeader')}
                </span>
              </FindMatchButton>
            </PlayQueueActions>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            <CustomGamesPanel
              currentPlayerId={player.id}
              maps={maps}
              nodes={nodes}
              selectedNodeId={selectedNodeId}
              disabled={isSearching}
            />
          </div>
        )}
      </div>
      <OfflineQueuePrompt playerId={player.id} />
    </main>
  )
}
