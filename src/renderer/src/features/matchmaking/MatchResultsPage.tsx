import { useVoiceDockText } from '../voice/voice-dock-copy'
import { PCashBetResult } from './PCashBetResult'
import { useTranslation } from '../i18n/i18n'
import { useProfileStore } from '../profile/profile.store'
import { ArrowRight, Trophy, UserPlus, UserRound } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { toast } from 'react-toastify'
import { twMerge } from 'tailwind-merge'
import { Button } from '../../components/ui/Button'
import { useDismissibleMenu } from '../../components/ui/use-dismissible-menu'
import { ProfileLevelProgress } from '../../components/ui/ProfileLevelProgress'
import { getMatchmakingModeLabel, isRankedMatchmakingMode } from '../../../../shared/matchmaking'
import { useAuthStore } from '../auth/auth.store'
import { DailyQuestsPanel } from '../daily-quests/DailyQuestsPanel'
import { useDailyQuestStore } from '../daily-quests/daily-quests.store'
import { useFriendsStore } from '../friends/friends.store'
import { OperationMatchProgress } from '../operations/OperationMatchProgress'
import { usePartyStore } from '../party/party.store'
import { MatchSurveyPrompt } from './MatchSurveyPrompt'
import { QueueAgainPrompt } from './QueueAgainPrompt'
import { PlayWindowMatchResult } from './PlayWindowMatchResult'
import type { MatchStanding } from '../../../../shared/leaderboard'
import { MatchLadderStanding } from './MatchLadderStanding'
import { useMatchmakingStore, type CompletedMatch } from './matchmaking.store'

export function MatchResultsPage({ match }: { match: CompletedMatch }): React.JSX.Element {
  const { t } = useTranslation()
  const voiceText = useVoiceDockText()
  const ratedMatch = !match.isCustomRoom && isRankedMatchmakingMode(match.mode)
  const currentPlayerId = useAuthStore((state) => state.session?.player.id)
  const ownResult = match.players.find((player) => player.id === currentPlayerId)
  const party = usePartyStore((state) => state.party)
  const visibleMmrPlayerIds = new Set([
    ...(currentPlayerId ? [currentPlayerId] : []),
    ...(party?.members.map((member) => member.id) ?? [])
  ])
  const forfeited = Boolean(currentPlayerId && match.afkForfeits?.includes(currentPlayerId))
  const questSnapshot = useDailyQuestStore((state) => forfeited ? null : state.snapshot)
  const rewards = useDailyQuestStore((state) =>
    !forfeited && state.lastMatchId === match.matchId ? state.lastMatchRewards : null
  )
  const friends = useFriendsStore((state) => state.friends)
  const requestFriend = useFriendsStore((state) => state.request)
  const maps = useMatchmakingStore((state) => state.maps)
  const mapDisplayName = maps.find((map) => map.id === match.mapId)?.displayName ?? match.mapId
  const currentPlayerTeam = match.teams.teamA.some((player) => player.id === currentPlayerId)
    ? 1
    : match.teams.teamB.some((player) => player.id === currentPlayerId)
      ? 2
      : null
  const didWin = !forfeited && (match.mode === 'ffa'
      ? currentPlayerId === match.winnerPlayerId
      : currentPlayerTeam !== null && currentPlayerTeam === match.winner)
  const resultLabel =
    forfeited ? 'Defeat' : match.mode === 'ffa' ? (didWin ? 'FFA winner' : 'FFA complete') : didWin ? 'Victory' : 'Defeat'
  const resultClassName = didWin ? 'text-emerald-300' : 'text-neutral-200'
  const resultsBackgroundClass = didWin
    ? 'bg-[radial-gradient(circle_at_50%_24%,rgba(16,185,129,0.30)_0%,rgba(6,95,70,0.18)_28%,rgba(10,10,10,0.70)_60%,rgba(10,10,10,0.97)_100%)]'
    : 'bg-[radial-gradient(circle_at_50%_24%,rgba(148,163,184,0.22)_0%,rgba(71,85,105,0.14)_30%,rgba(10,10,10,0.74)_60%,rgba(10,10,10,0.97)_100%)]'
  const score =
    currentPlayerTeam === 1
      ? [match.teamAScore, match.teamBScore]
      : currentPlayerTeam === 2
        ? [match.teamBScore, match.teamAScore]
        : match.winner === 1
          ? [match.teamAScore, match.teamBScore]
          : [match.teamBScore, match.teamAScore]
  const ffaPlayers =
    match.mode === 'ffa'
      ? [...match.players].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
      : []
  const ffaWinner = ffaPlayers.find((player) => player.id === match.winnerPlayerId)
  const currentFfaRank = ffaPlayers.findIndex((player) => player.id === currentPlayerId)
  const currentFfaPlayer = currentFfaRank >= 0 ? ffaPlayers[currentFfaRank] : null
  const [contextMenu, setContextMenu] = useState<{
    playerId: string
    x: number
    y: number
  } | null>(null)
  const contextMenuRef = useRef<HTMLDivElement>(null)
  useDismissibleMenu(Boolean(contextMenu), contextMenuRef, () => setContextMenu(null))
  const hasRewards = Boolean(rewards || questSnapshot || match.profileXp)
  const fetchStanding = ratedMatch && currentPlayerId ? window.api.leaderboard?.getMatchStanding : undefined
  const [standing, setStanding] = useState<MatchStanding | null | undefined>(undefined)
  const [requestedStep, setResultsStep] = useState<'missions' | 'standings' | 'summary'>(() =>
    hasRewards ? 'missions' : fetchStanding ? 'standings' : 'summary'
  )
  useEffect(() => {
    if (!fetchStanding || !currentPlayerId) return
    let active = true
    void fetchStanding(match.matchId).then(result => {
      if (active) setStanding(result?.entries.some(row => row.playerId === currentPlayerId) ? result : null)
    }).catch((error: unknown) => {
      console.warn('[Leaderboard] Match standing unavailable', error)
      if (active) setStanding(null)
    })
    return () => { active = false }
  }, [fetchStanding, match.matchId, currentPlayerId])

  const resultsStep = requestedStep === 'standings' && (!fetchStanding || standing === null) ? 'summary' : requestedStep
  const nextStage = resultsStep === 'missions' && fetchStanding ? 'standings' : 'summary'
  const stageDuration = resultsStep === 'missions' ? 8000 : standing ? 5000 : 10000
  useEffect(() => {
    if (resultsStep === 'summary') return
    let remainingMs = stageDuration
    let startedAt = 0
    let timeout: number | undefined

    const advance = (): void => {
      window.clearTimeout(timeout)
      setResultsStep(nextStage)
    }
    const resume = (): void => {
      if (document.hidden || !document.hasFocus() || timeout) return
      startedAt = Date.now()
      timeout = window.setTimeout(advance, remainingMs)
    }
    const pause = (): void => {
      if (!timeout) return
      window.clearTimeout(timeout)
      timeout = undefined
      remainingMs -= Date.now() - startedAt
    }
    const onFocusChange = (): void => {
      if (document.hidden || !document.hasFocus()) pause()
      else resume()
    }

    onFocusChange()
    window.addEventListener('focus', onFocusChange)
    window.addEventListener('blur', onFocusChange)
    document.addEventListener('visibilitychange', onFocusChange)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('focus', onFocusChange)
      window.removeEventListener('blur', onFocusChange)
      document.removeEventListener('visibilitychange', onFocusChange)
    }
  }, [resultsStep, stageDuration, nextStage])

  const showPlayerMenu = (event: MouseEvent<HTMLElement>, playerId: string): void => {
    event.preventDefault()
    setContextMenu({
      playerId,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 176)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - 48))
    })
  }

  const openPlayerProfile = (playerId: string): void => {
    setContextMenu(null)
    useProfileStore.getState().open(playerId)
  }

  const addFriend = (playerId: string): void => {
    setContextMenu(null)
    void requestFriend(playerId).then(() => {
      const { error, notice } = useFriendsStore.getState()
      if (error) toast.error(error)
      else if (notice) toast.success(notice)
    })
  }

  return (
    <section
      data-match-results={resultsStep}
      className="relative min-h-[calc(100vh-5rem)] bg-transparent px-5 py-10 text-center text-white"
    >
      <div
        className={`pointer-events-none fixed inset-0 z-0 ${resultsBackgroundClass}`}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none fixed inset-0 z-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.46)_0%,rgba(0,0,0,0.12)_42%,rgba(0,0,0,0.18)_100%)]"
        aria-hidden="true"
      />
      <PlayWindowMatchResult rewards={rewards} className="absolute top-4 right-5 z-20" />

      {resultsStep === 'missions' && (
        <div className="match-rewards-stage relative z-10 flex min-h-[calc(100vh-5rem)] items-center justify-center py-8">
          <div className="w-full max-w-3xl text-left">
            <div className="mb-7 flex items-end justify-between gap-6 px-1">
              <div>
                <p className="text-xs font-bold tracking-[.3em] text-sky-300 uppercase">
                  Match rewards
                </p>
                <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">
                  Match progress
                </h1>
                <p className="mt-2 text-sm text-white/50">
                  Your account level and mission progress from this match.
                </p>
              </div>
              <Button
                className="group shrink-0 border border-sky-300/30 bg-sky-400/10 text-sky-100 hover:bg-sky-400/20"
                onClick={() => setResultsStep(fetchStanding && standing !== null ? 'standings' : 'summary')}
              >
                Next{' '}
                <ArrowRight className="ml-2 size-4 transition-transform group-hover:translate-x-0.5" />
              </Button>
            </div>
            <PCashBetResult matchId={match.matchId} mode={match.mode} className="mb-4" />
            {match.profileXp && (
              <ProfileLevelProgress key={match.matchId} award={match.profileXp} className="mb-4" />
            )}
            {(rewards || questSnapshot) && (
              <DailyQuestsPanel
                snapshot={rewards ? null : questSnapshot}
                rewards={rewards}
                title="Mission progress"
                revealMatchProgress
              />
            )}
            <OperationMatchProgress />

          </div>
        </div>
      )}

      {resultsStep === 'standings' && (
        <div className="relative z-10 flex min-h-[calc(100vh-10rem)] items-center justify-center">
          <div className="w-full max-w-md">
            {standing && currentPlayerId ? (
              <MatchLadderStanding standing={standing} playerId={currentPlayerId} />
            ) : (
              <div role="status" className="text-3xl font-bold tabular-nums">{score[0]} — {score[1]}</div>
            )}
            {ownResult && (
              <p className="mb-4 text-lg font-bold tabular-nums">
                {ownResult.mmrAfter} MMR{' '}
                <span className={ownResult.mmrChange > 0 ? 'text-emerald-300' : ownResult.mmrChange < 0 ? 'text-rose-300' : 'text-neutral-300'}>
                  ({ownResult.mmrChange > 0 ? '+' : ''}{ownResult.mmrChange})
                </span>
              </p>
            )}
            <Button onClick={() => setResultsStep('summary')}>
              {t('legacy.continue')} <ArrowRight aria-hidden="true" className="ml-2 size-4" />
            </Button>
          </div>
        </div>
      )}
      {resultsStep === 'summary' && match.mode === 'ffa' && (
        <div className="relative z-10 mx-auto w-full max-w-5xl text-left">
          <header className="border-b border-white/10 pb-6">
            <p className="text-xs font-bold tracking-[0.22em] text-sky-300 uppercase">
              Match complete · FFA / Unranked
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Final standings
            </h1>
            <p className="mt-2 text-sm text-neutral-300">
              {ffaWinner
                ? `${ffaWinner.username} won with ${ffaWinner.kills} kills.`
                : 'The match has ended.'}
            </p>
          </header>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-4 border border-amber-300/25 bg-amber-400/10 p-5">
              <div className="flex size-12 shrink-0 items-center justify-center bg-amber-400/15 text-amber-300">
                <Trophy className="size-6" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-[0.18em] text-amber-300 uppercase">
                  Winner
                </p>
                <p className="mt-1 truncate text-xl font-semibold text-white">
                  {ffaWinner?.username ?? '—'}
                </p>
                <p className="mt-1 text-xs text-neutral-300">
                  {ffaWinner
                    ? `${ffaWinner.kills} kills · ${ffaWinner.deaths} deaths`
                    : 'Result unavailable'}
                </p>
              </div>
            </div>
            {currentFfaPlayer && (
              <div className="flex items-center justify-between gap-4 border border-sky-300/25 bg-sky-400/10 p-5">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold tracking-[0.18em] text-sky-300 uppercase">
                    Your result
                  </p>
                  <p className="mt-1 text-xl font-semibold text-white">
                    #{currentFfaRank + 1}{' '}
                    <span className="text-sm font-normal text-neutral-300">
                      of {ffaPlayers.length}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-neutral-300">
                    {currentFfaPlayer.kills} kills · {currentFfaPlayer.deaths} deaths
                  </p>
                </div>
                <span className="text-3xl font-bold tabular-nums text-sky-200">
                  #{currentFfaRank + 1}
                </span>
              </div>
            )}
          </div>

          <section className="mt-6 overflow-hidden border border-white/10 bg-neutral-950/80 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <h2 className="text-sm font-semibold tracking-[0.12em] text-white uppercase">
                Leaderboard
              </h2>
              <span className="text-xs text-neutral-400">{ffaPlayers.length} players</span>
            </div>
            <div className="grid grid-cols-[3rem_minmax(0,1fr)_3.5rem_3.5rem] gap-3 border-b border-white/10 px-5 py-2 text-[11px] font-bold tracking-[0.12em] text-neutral-400 uppercase sm:grid-cols-[3rem_minmax(0,1fr)_5rem_5rem_5rem]">
              <span>Rank</span>
              <span>Player</span>
              <span className="text-right">Kills</span>
              <span className="text-right">Deaths</span>
              <span className="hidden text-right sm:block">K/D</span>
            </div>
            <ol>
              {ffaPlayers.map((player, index) => (
                <li
                  key={player.id}
                  className={`grid ${player.isBot ? '' : 'cursor-context-menu'} grid-cols-[3rem_minmax(0,1fr)_3.5rem_3.5rem] items-center gap-3 border-b border-white/5 px-5 py-3 text-sm last:border-0 sm:grid-cols-[3rem_minmax(0,1fr)_5rem_5rem_5rem] ${
                    player.id === currentPlayerId
                      ? 'bg-sky-400/10'
                      : index === 0
                        ? 'bg-amber-400/5'
                        : 'hover:bg-white/5'
                  }`}
                  onContextMenu={
                    player.isBot ? undefined : (event) => showPlayerMenu(event, player.id)
                  }
                  title={player.isBot ? undefined : 'Right-click to view profile'}
                >
                  <span
                    className={`font-semibold tabular-nums ${index === 0 ? 'text-amber-300' : 'text-neutral-400'}`}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="flex min-w-0 items-center gap-2">
                    {player.isBot ? (
                      <span className="truncate font-medium text-white">{player.username}</span>
                    ) : (
                      <button
                        type="button"
                        className="truncate px-2 py-1 text-left font-medium text-white underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-sky-300"
                        onClick={() => openPlayerProfile(player.id)}
                      >
                        {player.username}
                      </button>
                    )}
                    {player.isBot && (
                      <span className="shrink-0 text-[10px] font-semibold text-neutral-300">
                        {t('scoreboard.botTag')}
                      </span>
                    )}
                    {index === 0 && (
                      <Trophy className="size-3.5 shrink-0 text-amber-300" aria-label="Winner" />
                    )}
                    {player.id === currentPlayerId && (
                      <span className="shrink-0 text-[10px] font-bold tracking-wide text-sky-300 uppercase">
                        You
                      </span>
                    )}
                  </span>
                  <span className="text-right font-semibold tabular-nums text-white">
                    {player.kills}
                  </span>
                  <span className="text-right tabular-nums text-neutral-300">{player.deaths}</span>
                  <span className="hidden text-right tabular-nums text-neutral-400 sm:block">
                    {player.deaths === 0
                      ? player.kills.toFixed(2)
                      : (player.kills / player.deaths).toFixed(2)}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}

      {resultsStep === 'summary' && match.mode !== 'ffa' && (
        <div className="relative z-10">
          <p className={`text-xs font-bold tracking-[.3em] uppercase ${resultClassName}`}>
            Match complete
          </p>
          <h1 className={`mt-2 text-6xl font-black tracking-[.12em] uppercase ${resultClassName}`}>
            {resultLabel}
          </h1>
          <p className="mt-2 text-3xl font-bold text-white">
            {score[0]} <span className="text-neutral-500">—</span> {score[1]}
          </p>
          <p className="mt-3 text-sm font-semibold tracking-[0.16em] text-neutral-300 uppercase">
            {getMatchmakingModeLabel(match.mode)} ·{' '}
            {t(match.isCustomRoom ? 'play.customGame' : ratedMatch ? 'bet.ranked' : 'bet.unranked')}
          </p>
          <PCashBetResult
            matchId={match.matchId}
            mode={match.mode}
            className="mx-auto mt-4 mb-4 w-full max-w-2xl"
          />
          <>
            <Team
              label={match.winner === 1 ? 'Team 1 · Winners' : 'Team 1'}
              players={match.teams.teamA}
              stats={match.players}
              ratedMatch={ratedMatch}
              compact={match.mode !== '5v5' && match.mode !== 'unrated'}
              visibleMmrPlayerIds={visibleMmrPlayerIds}
              onPlayerContextMenu={showPlayerMenu}
            />
            <Team
              label={match.winner === 2 ? 'Team 2 · Winners' : 'Team 2'}
              players={match.teams.teamB}
              stats={match.players}
              ratedMatch={ratedMatch}
              compact={match.mode !== '5v5' && match.mode !== 'unrated'}
              visibleMmrPlayerIds={visibleMmrPlayerIds}
              onPlayerContextMenu={showPlayerMenu}
            />
          </>
        </div>
      )}

      {resultsStep === 'summary' && <QueueAgainPrompt />}

      {resultsStep === 'summary' && (
        <MatchSurveyPrompt
          matchId={match.matchId}
          mapDisplayName={mapDisplayName}
          mode={match.mode}
        />
      )}

      {contextMenu &&
        createPortal(
          <div
            ref={contextMenuRef}
            className="fixed z-50 min-w-40 overflow-hidden  border border-white/15 bg-neutral-800 py-1 text-left text-neutral-100 shadow-xl"
            style={{ left: contextMenu.x, top: contextMenu.y }}
            role="menu"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="flex w-full items-center gap-2 px-3 py-2 text-sm text-neutral-100 hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none"
              role="menuitem"
              onClick={() => openPlayerProfile(contextMenu.playerId)}
            >
              <UserRound className="size-4 text-sky-300" aria-hidden="true" />{' '}
              {voiceText('viewProfile')}
            </button>
            {contextMenu.playerId !== currentPlayerId && (
              <button
                type="button"
                className="flex w-full items-center gap-2 px-3 py-2 text-sm text-neutral-100 hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none disabled:cursor-not-allowed disabled:text-white/35"
                role="menuitem"
                disabled={friends.some((friend) => friend.id === contextMenu.playerId)}
                onClick={() => addFriend(contextMenu.playerId)}
              >
                <UserPlus className="size-4 text-emerald-300" aria-hidden="true" />
                {friends.some((friend) => friend.id === contextMenu.playerId)
                  ? t('profile.alreadyFriends')
                  : t('profile.addFriend')}
              </button>
            )}
          </div>,
          document.body
        )}
    </section>
  )
}
function Team({
  label,
  players,
  stats,
  ratedMatch,
  compact = false,
  className,
  visibleMmrPlayerIds,
  onPlayerContextMenu
}: {
  label: string
  players: CompletedMatch['teams']['teamA']
  stats: CompletedMatch['players']
  ratedMatch: boolean
  compact?: boolean
  className?: string
  visibleMmrPlayerIds: Set<string>
  onPlayerContextMenu: (event: MouseEvent<HTMLElement>, playerId: string) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className={twMerge('mx-auto mt-8 max-w-6xl', compact && 'max-w-[43rem]', className)}>
      <h2 className="mb-3 text-left text-xs font-bold tracking-[.2em] text-neutral-300 uppercase">
        {label}
      </h2>
      <div
        className={twMerge('grid gap-3 sm:grid-cols-2 lg:grid-cols-5', compact && 'lg:grid-cols-3')}
      >
        {players.map((p) => {
          const playerStats = stats.find((item) => item.id === p.id)
          const canViewMmrChange = visibleMmrPlayerIds.has(p.id)
          return (
            <article
              key={p.id}
              className="cursor-context-menu border border-white/15 bg-black/45 p-4 text-left shadow-lg backdrop-blur-sm transition hover:border-white/25 hover:bg-black/55"
              onContextMenu={(event) => onPlayerContextMenu(event, p.id)}
              title="Right-click to view profile"
            >
              <button
                type="button"
                className="max-w-full truncate px-2 py-1 text-left text-lg font-bold text-white underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-sky-300"
                onClick={() => useProfileStore.getState().open(p.id)}
              >
                {p.username}
              </button>
              <p className="mt-5 text-xs text-neutral-400">K / A / D</p>
              <p className="text-xl font-bold text-neutral-200">
                {playerStats
                  ? `${playerStats.kills} / ${playerStats.assists} / ${playerStats.deaths}`
                  : '— / — / —'}
              </p>
              <p className="mt-3 text-xs text-neutral-400">MMR</p>
              <p
                className={`font-mono text-sm font-semibold tabular-nums ${
                  ratedMatch && playerStats && canViewMmrChange
                    ? playerStats.mmrChange > 0
                      ? 'text-emerald-400'
                      : playerStats.mmrChange < 0
                        ? 'text-rose-300'
                        : 'text-neutral-300'
                    : 'text-neutral-300'
                }`}
              >
                {playerStats
                  ? ratedMatch
                    ? canViewMmrChange
                      ? `${playerStats.mmrChange >= 0 ? '+' : ''}${playerStats.mmrChange}`
                      : '—'
                    : t('bet.unranked')
                  : '—'}
              </p>
              <p className="mt-3 text-xs font-medium text-neutral-400">
                HS% {playerStats?.headshotPercent ?? 0} · ADR {playerStats?.adr.toFixed(1) ?? '0.0'}
              </p>
            </article>
          )
        })}
      </div>
    </div>
  )
}
