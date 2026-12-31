import { LiveNowHint, LiveNowSection } from '../live-games/LiveNow'
import { configuredGames } from '../settings/game-availability'
import { Button } from '../../components/ui/Button'
import { useClassicMode } from '../settings/classic-mode.store'
import { InventoryDialogs } from '../inventory/InventoryPage'
import { isMobileWeb, isWebRuntime } from '../../web-runtime'
import { LauncherWindow } from '../../components/ui/LauncherWindow'
import { useTranslation } from '../i18n/i18n'
import { CommunitiesPage } from '../communities/CommunitiesPage'
import { useCommunitiesStore } from '../communities/communities.store'
import { AdminDemosPage } from '../admin-demos/AdminDemosPage'
import { useAdminDemosStore } from '../admin-demos/admin-demos.store'
import {
  Component,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type JSX,
  type ReactNode
} from 'react'
import dustBackground from '../../assets/dust.jpg'
import { LobbyNavigation } from '../../components/ui/lobby/Navigation'
import { useAuthStore } from '../auth/auth.store'
import { useDailyQuestStore } from '../daily-quests/daily-quests.store'
import { IdleActionHint } from '../guidance/IdleActionHint'
import { PartyInvitationModal } from '../party/PartyInvitationModal'
import { PartyChat } from '../party/PartyChat'
import { classicModelPath, modelForSlot, presentationModelPath } from '../party/party-models'
import { PartyModelScene, type PartySceneStatus } from '../party/PartyModelScene'
import { LobbySocialSidebar } from '../party/LobbySocialSidebar'
import { usePartyStore } from '../party/party.store'
import { useLobbyLoadoutStore } from '../party/lobby-loadout.store'
import type { AuthPlayer } from '../../../../shared/auth'
import type { PendingMatchSurvey } from '../../../../shared/match-history'
import type { Party, PartyMember } from '../../../../shared/party'
import { MatchReadyOverlay } from './MatchReadyOverlay'
import { NewsAnnouncement } from '../news/NewsAnnouncement'
import { PlayPage } from './PlayPage'
import { useMatchmakingStore } from './matchmaking.store'
import { useCustomGamesStore } from './custom-games.store'
import { useNavigationStore, type LobbyPageId } from '../navigation/navigation.store'
import { pageIcons } from '../navigation/page-icons'
import { SettingsPage } from '../settings/SettingsPage'
import { useGameSettingsStore } from '../settings/game-settings.store'
import { ProfilePage } from '../profile/ProfilePage'
import { ShopPage } from '../skins/ShopPage'
import { CollectionPage } from '../skins/CollectionPage'
import { useCollectionsStore } from '../skins/collections.store'
import { MatchResultsPage } from './MatchResultsPage'
import { useQueueWarmupStore } from './queue-warmup.store'
import { MatchSurveyPrompt } from './MatchSurveyPrompt'
import {
  deferMatchSurveyForSession,
  isMatchSurveyDeferredForSession,
  reopenMatchSurveyForSession
} from './match-survey-session'
import { NewsPage } from '../news/NewsPage'
import { LobbyNewsPanel } from '../news/LobbyNewsPanel'
import { useNewsVisibilityStore } from '../news/news-visibility.store'
import { LeaderboardPage } from '../leaderboard/LeaderboardPage'
import { useFriendsStore } from '../friends/friends.store'
import { launcherAudio } from '../audio/audio.manager'
import { PartnerBackground } from '../partner-branding/PartnerBackground'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'

function StoreContent() {
  const selected = useCollectionsStore((state) => state.selectedId)
  return selected ? <CollectionPage /> : <ShopPage />
}

const pageLabels: Record<Exclude<LobbyPageId, 'lobby' | 'play'>, string> = {
  demos: 'Admin demos',
  leaderboard: 'Leaderboard',
  store: 'Store',
  news: 'News',
  communities: 'Communities',
  settings: 'Settings',
  profile: 'Profile'
}

const defaultWeaponModelPath = (weaponKey: string): string =>
  `p_${weaponKey === 'mp5navy' ? 'mp5' : weaponKey}.mdl`

class LobbyModelErrorBoundary extends Component<
  { children: ReactNode; onFailure: () => void },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[Lobby] 3D scene failed; leaving the launcher UI available', error, info)
    this.props.onFailure()
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

interface LobbySceneProps {
  player: AuthPlayer
  party: Party | null
}

const soloLobbyMember = (player: AuthPlayer): PartyMember => ({
  id: player.id,
  username: player.username,
  mmr: player.mmr,
  level: player.level,
  levelTitle: player.levelTitle,
  xpIntoLevel: player.xpIntoLevel,
  xpForNextLevel: player.xpForNextLevel,
  lobbyPlayerModel: null,
  lobbyWeaponSkinId: null,
  lobbyWeaponKey: 'ak47',
  lobbyWeaponModelPath: null,
  clientMode: 'desktop'
})

const LobbyScene = memo(function LobbyScene({ player, party }: LobbySceneProps): JSX.Element {
  const { t } = useTranslation()
  const classic = useClassicMode((s) => s.enabled)
  const [sceneStatus, setSceneStatus] = useState<PartySceneStatus>('loading')
  const showFallback = useNavigationStore((state) => state.page === 'lobby')
  const failScene = useCallback(() => setSceneStatus('error'), [])
  const scroller = useRef<HTMLDivElement>(null)
  // Leaving or returning to the home view by any route starts it at the top.
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [showFallback])
  const communityOnly =
    usePartnerBrandingStore((state) => state.branding?.communityBrandOnly === true) ||
    Boolean(document.querySelector('meta[name="16c-brand-only"]'))
  const railEnabled = useNewsVisibilityStore((state) => state.visibility?.railEnabled)
  const lobbyPlayerModel = useLobbyLoadoutStore((state) => state.playerModel)
  const lobbyWeaponKey = useLobbyLoadoutStore((state) => state.weaponKey)
  const lobbyWeaponModelPath = useLobbyLoadoutStore((state) => state.weaponModelPath)
  const lobbyWeaponSkinId = useLobbyLoadoutStore((state) => state.weaponSkinId)
  const members = party?.members ?? [soloLobbyMember(player)]

  return (
    <div
      ref={scroller}
      data-page-scroll="lobby"
      className="fixed inset-0 z-0 flex min-h-screen flex-col overflow-y-auto pt-16 sm:pt-20 mobile:pt-12!"
    >
      {/* On the home view the background belongs to the scene: it is one
          screen tall and scrolls away with it, leaving the list on black. The
          other pages keep the page's own fixed background (see LobbyPage). */}
      {showFallback && (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-screen overflow-hidden bg-neutral-950 bg-cover bg-center"
          style={{ backgroundImage: `url(${dustBackground})` }}
          aria-hidden="true"
        >
          <PartnerBackground className="absolute" />
        </div>
      )}
      {/* Never shorter than the window below the menu, so the list under it starts off screen. */}
      <div className="relative flex min-h-[calc(100vh-4rem)] flex-1 shrink-0 sm:min-h-[calc(100vh-5rem)] mobile:min-h-[calc(100dvh-3rem)]!">
        {!communityOnly && railEnabled && (
          <LobbyNewsPanel className="absolute top-0 left-0 z-10 h-full" />
        )}
        <LobbyModelErrorBoundary onFailure={failScene}>
          <PartyModelScene
            paused={!showFallback}
            onStatus={setSceneStatus}
            actors={members.map((member, index) => {
              const isCurrentPlayer = member.id === player.id
              const fallbackModelPath = modelForSlot(index, member)
              const selectedModelPath = isCurrentPlayer
                ? lobbyPlayerModel
                : (member.lobbyPlayerModel ?? fallbackModelPath)
              return {
                member,
                modelPath: presentationModelPath(
                  classic
                    ? classicModelPath(selectedModelPath, fallbackModelPath)
                    : selectedModelPath
                ),
                fallbackModelPath,
                weaponPath: classic
                  ? defaultWeaponModelPath(isCurrentPlayer ? lobbyWeaponKey : member.lobbyWeaponKey)
                  : isCurrentPlayer
                    ? (lobbyWeaponModelPath ?? defaultWeaponModelPath(lobbyWeaponKey))
                    : (member.lobbyWeaponModelPath ??
                      defaultWeaponModelPath(member.lobbyWeaponKey)),
                weaponSkinId: classic
                  ? null
                  : isCurrentPlayer
                    ? lobbyWeaponSkinId
                    : member.lobbyWeaponSkinId,
                weaponKey: isCurrentPlayer ? lobbyWeaponKey : member.lobbyWeaponKey,
                isLeader: party?.leaderId === member.id,
                isCurrentPlayer
              }
            })}
            className="h-full min-h-[calc(100vh-5rem)] w-full mobile:min-h-[calc(100dvh-3rem)]!"
          />
        </LobbyModelErrorBoundary>
        {showFallback && sceneStatus !== 'ready' && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-4 md:pr-72 md:pl-60">
            <section className="pointer-events-auto w-full max-w-sm border border-white/15 bg-neutral-950/95 p-6 text-center">
              <p className="truncate text-lg font-semibold">{player.username}</p>
              <p role="status" className="mt-2 min-h-16 text-sm text-neutral-300">
                {t(sceneStatus === 'error' ? 'lobby.sceneUnavailable' : 'lobby.sceneLoading')}
              </p>
              {!isMobileWeb() && (
                <Button
                  className="mt-4 w-full"
                  onClick={() => useNavigationStore.getState().navigate('play')}
                >
                  {t('nav.play')}
                </Button>
              )}
            </section>
          </div>
        )}
        <LiveNowHint />
      </div>
      {/* Below the scene: scrolling down shows the matches being played now. */}
      <LiveNowSection className="md:pr-72 md:pl-60" />
    </div>
  )
})

export function LobbyPage(): JSX.Element {
  const communityOnly =
    usePartnerBrandingStore((state) => state.branding?.communityBrandOnly === true) ||
    Boolean(document.querySelector('meta[name="16c-brand-only"]'))
  const popupEnabled = useNewsVisibilityStore((state) => state.visibility?.popupEnabled)
  const refreshNewsVisibility = useNewsVisibilityStore((state) => state.refresh)
  useEffect(() => {
    void refreshNewsVisibility()
    const interval = window.setInterval(() => void refreshNewsVisibility(), 60_000)
    return () => window.clearInterval(interval)
  }, [refreshNewsVisibility])
  const { t } = useTranslation()
  const player = useAuthStore((state) => state.session?.player)
  const party = usePartyStore((state) => state.party)
  const startParty = usePartyStore((state) => state.start)
  const stopParty = usePartyStore((state) => state.stop)
  const startFriends = useFriendsStore((state) => state.start)
  const stopFriends = useFriendsStore((state) => state.stop)
  const questSnapshot = useDailyQuestStore((state) => state.snapshot)
  const questStatus = useDailyQuestStore((state) => state.status)
  const questError = useDailyQuestStore((state) => state.error)
  const startDailyQuests = useDailyQuestStore((state) => state.start)
  const stopDailyQuests = useDailyQuestStore((state) => state.stop)
  const page = useNavigationStore((state) => state.page)
  const scopedName = usePartnerBrandingStore((state) =>
    state.branding?.communityBrandOnly ? state.branding.communityName : null
  )
  const communityName = useCommunitiesStore((state) => state.currentCommunity?.name)
  const canBypassLeaveRestriction = useCommunitiesStore((state) => state.canBypassLeaveRestriction)
  const leaveRestricted = usePartnerBrandingStore(
    (state) => state.branding?.allowOtherCommunities === false
  )
  const communityTitle =
    scopedName ??
    (leaveRestricted && !canBypassLeaveRestriction && communityName
      ? communityName
      : t('directory.title'))
  const playView = useCustomGamesStore((state) => state.playView)
  const navigate = useNavigationStore((state) => state.navigate)
  useEffect(() => {
    if (sessionStorage.getItem('store-promo-code')) {
      useCollectionsStore.getState().close()
      navigate('store')
    }
  }, [navigate])
  const setProfileTab = useNavigationStore((state) => state.setProfileTab)
  const requiresGameSetup = useGameSettingsStore(
    (state) => !isWebRuntime() && state.requiresGameSetup
  )
  const connectMatchmaking = useMatchmakingStore((state) => state.connect)
  const queueStatus = useMatchmakingStore((state) => state.queueStatus)
  const readyAutoAccept = useMatchmakingStore((state) => state.readyAutoAccept)
  const gameExitCount = useMatchmakingStore((state) => state.gameExitCount)
  const serverRestarting = useMatchmakingStore((state) => state.serverRestarting)
  const completedPrimaryMatch = useMatchmakingStore((state) => state.completedMatch)
  const completedWarmupMatch = useQueueWarmupStore((state) => state.completedMatch)
  const completedMatch = completedPrimaryMatch ?? completedWarmupMatch
  const dismissCompletedMatch = useCallback(() => {
    useMatchmakingStore.getState().dismissCompletedMatch()
    useQueueWarmupStore.getState().dismissCompletedMatch()
  }, [])
  const refreshLobbyLoadout = useLobbyLoadoutStore((state) => state.refresh)
  const matchNavigationLocked = [
    'match_found',
    'ready_check',
    'countdown',
    'starting_server',
    'server_ready'
  ].includes(queueStatus)
  const matchNeedsAttention = queueStatus === 'match_found' || queueStatus === 'ready_check'
  // The play page keeps the window's height through the ready check too: the custom room
  // sizes itself from that height and is empty without it.
  const showingPlaySelection =
    page === 'play' &&
    !completedMatch &&
    ['idle', 'joining', 'queued', 'leaving', 'match_found', 'ready_check'].includes(queueStatus)
  const [installationReady, setInstallationReady] = useState<boolean | null>(null)
  const [friendsRailMode, setFriendsRailMode] = useState<'collapsed' | 'peek' | 'pinned'>(
    // A phone has no room to keep the list open beside the page.
    isMobileWeb() ? 'collapsed' : 'pinned'
  )
  const friendsCollapsed = friendsRailMode === 'collapsed'
  const [friendsHoverOpenDisabledUntil, setFriendsHoverOpenDisabledUntil] = useState(0)
  const [missionsOpen, setMissionsOpen] = useState(false)
  const [seenMissionsKey, setSeenMissionsKey] = useState<string | null>(null)
  const [pendingSurveyState, setPendingSurveyState] = useState<{
    playerId: string
    survey: PendingMatchSurvey | null
  } | null>(null)
  const [surveyDeferred, setSurveyDeferred] = useState(false)
  const pendingSurvey =
    pendingSurveyState && pendingSurveyState.playerId === player?.id
      ? pendingSurveyState.survey
      : null
  const missionsKey = questSnapshot
    ? `${questSnapshot.date}:${questSnapshot.quests.map((quest) => `${quest.id}:${quest.progress}:${quest.completed}`).join('|')}`
    : null
  const missionsNeedAttention =
    Boolean(questSnapshot?.quests.length) && missionsKey !== seenMissionsKey
  const idleHintTarget =
    matchNavigationLocked ||
    completedMatch ||
    (pendingSurvey && !surveyDeferred) ||
    requiresGameSetup
      ? null
      : page === 'lobby'
        ? missionsNeedAttention && !missionsOpen
          ? 'missions'
          : queueStatus === 'idle'
            ? 'play'
            : null
        : page === 'play' && playView === 'matchmaking' && queueStatus === 'idle'
          ? 'find-match'
          : null
  useEffect(() => {
    void refreshLobbyLoadout()
  }, [refreshLobbyLoadout])
  const handleNavigate = (nextPage: LobbyPageId): void => {
    if (matchNavigationLocked && nextPage !== 'settings' && nextPage !== 'play') return
    if (completedMatch) dismissCompletedMatch()
    if (nextPage === 'profile') collapseFriendsSidebar()
    if (nextPage === 'communities') {
      if (!isMobileWeb()) setFriendsRailMode('pinned')
      if (!useCommunitiesStore.getState().editing) useCommunitiesStore.getState().setView('home')
    }
    if (nextPage === 'profile') setProfileTab('overview')
    setMissionsOpen(false)
    navigate(nextPage)
  }

  const handleToggleMissions = (): void => {
    setMissionsOpen((open) => !open)
    setSeenMissionsKey(missionsKey)
  }

  useEffect(() => {
    if (!missionsOpen) return
    const closeOnOutsideClick = (event: PointerEvent): void => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-missions-ui]')) {
        setMissionsOpen(false)
        setSeenMissionsKey(missionsKey)
      }
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [missionsKey, missionsOpen])

  const collapseFriendsSidebar = (): void => {
    setFriendsRailMode('collapsed')
    setFriendsHoverOpenDisabledUntil(Date.now() + 1_000)
  }

  const handleFriendsPinToggle = (): void => {
    if (friendsRailMode === 'pinned') collapseFriendsSidebar()
    else setFriendsRailMode('pinned')
  }

  useEffect(() => {
    if (!player?.id) return

    let active = true
    void window.api.matchHistory
      .getPendingSurvey()
      .then((pending) => {
        if (active) {
          setPendingSurveyState({ playerId: player.id, survey: pending })
          setSurveyDeferred(
            pending ? isMatchSurveyDeferredForSession(player.id, pending.matchId) : false
          )
        }
      })
      .catch(() => {
        if (active) setPendingSurveyState({ playerId: player.id, survey: null })
      })

    return () => {
      active = false
    }
  }, [player?.id])

  useEffect(() => {
    startParty()
    startFriends()
    startDailyQuests()
    return () => {
      stopParty()
      stopFriends()
      stopDailyQuests()
    }
  }, [startDailyQuests, startFriends, startParty, stopDailyQuests, stopFriends, stopParty])

  useEffect(() => {
    void connectMatchmaking()
  }, [connectMatchmaking])

  useEffect(() => {
    if (page !== 'lobby' || queueStatus !== 'idle' || completedMatch) return
    void window.api.updater.checkAfterGameAtLobby().catch((error: unknown) => {
      console.warn('[Updater] Post-game check could not start:', error)
    })
  }, [completedMatch, gameExitCount, page, queueStatus])

  useEffect(() => {
    const navigateOnEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return
      if (document.querySelector('[role="dialog"]')) return
      if (missionsOpen) {
        event.preventDefault()
        setMissionsOpen(false)
        setSeenMissionsKey(missionsKey)
        return
      }
      if (matchNavigationLocked) return
      event.preventDefault()
      const showingResults = Boolean(
        useMatchmakingStore.getState().completedMatch ||
        useQueueWarmupStore.getState().completedMatch
      )
      if (showingResults) dismissCompletedMatch()
      const nextPage = page === 'lobby' && !showingResults ? 'settings' : 'lobby'
      launcherAudio.playSfx(nextPage === 'settings' ? 'forward' : 'backward')
      navigate(nextPage)
    }

    window.addEventListener('keydown', navigateOnEscape, true)
    return () => window.removeEventListener('keydown', navigateOnEscape, true)
  }, [dismissCompletedMatch, matchNavigationLocked, missionsKey, missionsOpen, navigate, page])

  useEffect(() => {
    let active = true
    if (isWebRuntime()) return undefined
    const check = () => {
      void configuredGames()
        .then((games) => {
          if (active) {
            setInstallationReady(games.length > 0)
            useGameSettingsStore.setState({ requiresGameSetup: games.length === 0 })
          }
        })
        .catch(() => {
          if (active) setInstallationReady(false)
        })
    }
    check()
    const timer = window.setInterval(check, 1500)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (installationReady === false && page !== 'settings' && !matchNeedsAttention) {
      navigate('settings')
    }
  }, [installationReady, matchNeedsAttention, navigate, page])

  useEffect(() => {
    const currentPage = useNavigationStore.getState().page
    if (queueStatus === 'queued') {
      if (currentPage !== 'settings') navigate('lobby')
      return
    }
    if (
      !matchNeedsAttention &&
      queueStatus !== 'idle' &&
      queueStatus !== 'joining' &&
      queueStatus !== 'leaving' &&
      (currentPage !== 'settings' || matchNeedsAttention)
    ) {
      navigate('play')
    }
  }, [matchNeedsAttention, navigate, queueStatus])

  useEffect(() => {
    useAdminDemosStore.getState().reset()
    if (player?.id) void useAdminDemosStore.getState().load()
    return () => useAdminDemosStore.getState().reset()
  }, [player?.id])

  if (!player) return <main className="min-h-screen bg-neutral-950" />

  if (serverRestarting) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-neutral-950 p-6 text-center text-white">
        <section className="w-full max-w-md border border-amber-300/40 bg-amber-300/10 p-8 shadow-2xl">
          <p className="text-xs font-bold tracking-[0.22em] text-amber-300 uppercase">
            Server update
          </p>
          <h1 className="mt-3 text-2xl font-semibold">Reconnecting shortly</h1>
          <p className="mt-3 text-sm leading-relaxed text-amber-100/80">
            {serverRestarting.message}
          </p>
          <p className="mt-5 text-xs text-neutral-400">
            The launcher will reconnect automatically in about{' '}
            {Math.ceil(serverRestarting.retryAfterMs / 1_000)} seconds.
          </p>
        </section>
      </main>
    )
  }

  const content = requiresGameSetup ? (
    <SettingsPage />
  ) : completedMatch ? (
    <MatchResultsPage key={completedMatch.matchId} match={completedMatch} />
  ) : page === 'play' ? (
    <PlayPage friendsCollapsed={friendsCollapsed} />
  ) : page === 'demos' ? (
    <AdminDemosPage />
  ) : page === 'settings' ? (
    <SettingsPage />
  ) : page === 'profile' ? (
    <ProfilePage />
  ) : page === 'store' ? (
    <StoreContent />
  ) : page === 'communities' ? (
    <CommunitiesPage friendsCollapsed={friendsCollapsed} />
  ) : page === 'news' && !communityOnly ? (
    <NewsPage />
  ) : page === 'leaderboard' ? (
    <LeaderboardPage />
  ) : page === 'lobby' ? null : (
    <main className="flex min-h-[calc(100vh-5rem)] items-center justify-center bg-neutral-950/90 p-6">
      <div className="text-center">
        <p className="text-xs font-bold tracking-[0.18em] text-sky-400 uppercase">
          {pageLabels[page]}
        </p>
        <h1 className="mt-3 text-3xl font-semibold">Coming soon</h1>
      </div>
    </main>
  )

  const showingMatchSession =
    !requiresGameSetup &&
    page === 'play' &&
    ['countdown', 'starting_server', 'server_ready'].includes(queueStatus)

  return (
    <main
      className="relative min-h-screen bg-neutral-950 bg-cover bg-center bg-fixed text-white"
      // The home view draws the background inside its own scrolling scene.
      style={page === 'lobby' ? undefined : { backgroundImage: `url(${dustBackground})` }}
    >
      {page !== 'lobby' && <PartnerBackground />}
      <LobbyScene player={player} party={party} />
      {page === 'lobby' && !completedMatch && pendingSurvey && !surveyDeferred && (
        <MatchSurveyPrompt
          key={pendingSurvey.matchId}
          matchId={pendingSurvey.matchId}
          mapDisplayName={pendingSurvey.mapDisplayName}
          mode={pendingSurvey.mode}
          onAnswered={() => setPendingSurveyState({ playerId: player.id, survey: null })}
          onDeferred={() => {
            deferMatchSurveyForSession(player.id, pendingSurvey.matchId)
            setSurveyDeferred(true)
          }}
        />
      )}
      <LobbyNavigation
        activePage={page}
        onNavigate={handleNavigate}
        showBackToLobby={!completedMatch && !matchNavigationLocked}
        locked={matchNavigationLocked}
        missionsOpen={missionsOpen && !matchNavigationLocked}
        onToggleMissions={handleToggleMissions}
        missionSnapshot={questSnapshot}
        missionLoading={questStatus === 'loading'}
        missionError={questError}
        showDeferredSurvey={Boolean(pendingSurvey && surveyDeferred && !completedMatch)}
        onOpenDeferredSurvey={() => {
          if (!player || !pendingSurvey) return
          reopenMatchSurveyForSession(player.id, pendingSurvey.matchId)
          setSurveyDeferred(false)
          handleNavigate('lobby')
        }}
      />
      <IdleActionHint targetId={idleHintTarget} />
      <PartyInvitationModal />
      <PartyChat />
      <LobbySocialSidebar
        communityOnly={page === 'communities'}
        playerId={player.id}
        collapsed={friendsCollapsed}
        pinned={friendsRailMode === 'pinned'}
        onHoverOpen={() => setFriendsRailMode('peek')}
        onPinnedOpen={() => setFriendsRailMode('pinned')}
        onAutoClose={() => setFriendsRailMode((mode) => (mode === 'peek' ? 'collapsed' : mode))}
        onPinToggle={handleFriendsPinToggle}
        hoverOpenDisabledUntil={friendsHoverOpenDisabledUntil}
      />
      <InventoryDialogs />
      {content && (
        <div
          className={`vgui-page-host relative z-10 transition-[padding-right] duration-300 ease-out ${showingMatchSession ? 'h-dvh overflow-hidden pt-16 sm:pt-20 mobile:pt-12!' : 'bg-linear-to-t from-neutral-950 via-neutral-950/80 to-neutral-950/25 pt-16 backdrop-blur-md sm:pt-20 mobile:pt-12!'} ${showingMatchSession ? '' : showingPlaySelection || page === 'store' ? 'h-dvh overflow-hidden' : 'min-h-screen'} ${
            // The friends rail renders nothing while a match needs attention, so
            // its reserved width must be released for the whole match lifecycle.
            matchNavigationLocked ? 'md:pr-0' : friendsCollapsed ? 'md:pr-11' : 'md:pr-72'
          }`}
        >
          <LauncherWindow
            icon={pageIcons[requiresGameSetup ? 'settings' : page]}
            fitContent={Boolean(!requiresGameSetup && (completedMatch || showingMatchSession))}
            title={
              completedMatch && !requiresGameSetup
                ? t('theme.matchResults')
                : page === 'communities'
                  ? communityTitle
                  : t(
                      page === 'profile'
                        ? 'nav.profile'
                        : page === 'demos'
                          ? 'nav.demos'
                          : page === 'leaderboard'
                            ? 'nav.leaderboard'
                            : page === 'store'
                              ? 'nav.store'
                              : page === 'news'
                                ? 'nav.news'
                                : page === 'settings' || requiresGameSetup
                                  ? 'nav.settings'
                                  : page === 'play'
                                    ? 'nav.play'
                                    : 'nav.home'
                    )
            }
            className={page === 'profile' ? 'max-w-[1800px]' : 'max-w-[1440px]'}
            hostClassName={
              matchNavigationLocked
                ? 'vgui-page-window-host'
                : friendsCollapsed
                  ? 'vgui-page-window-host vgui-friends-collapsed'
                  : 'vgui-page-window-host vgui-with-friends'
            }
            onClose={
              matchNavigationLocked || requiresGameSetup ? undefined : () => handleNavigate('lobby')
            }
          >
            {content}
          </LauncherWindow>
        </div>
      )}
      {/* Held until the ready check opens: before that its buttons cannot answer. */}
      {queueStatus === 'ready_check' && !readyAutoAccept && <MatchReadyOverlay />}
      {!requiresGameSetup &&
        !completedMatch &&
        queueStatus === 'idle' &&
        (page === 'lobby' || page === 'play') &&
        !communityOnly &&
        popupEnabled && <NewsAnnouncement />}
    </main>
  )
}
