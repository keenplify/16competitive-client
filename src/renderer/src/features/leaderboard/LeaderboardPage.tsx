import './leaderboard-placement.css'
import { useCommunityLinks } from '../community/links'
import { useTranslation } from '../i18n/i18n'
import { useProfileStore } from '../profile/profile.store'
import { Download, Globe2, Map, Trophy } from 'lucide-react'
import { useEffect, useMemo, useState, type JSX } from 'react'
import { TabList } from '../../components/ui/TabList'
import { useLeaderboardStore } from './leaderboard.store'
import type { FeaturedRankedLadder } from '../../../../shared/leaderboard'
import { CountryFlag } from '../../components/CountryFlag'
import { serverClockNow } from '../../../../shared/server-clock'
import { Button } from '../../components/ui/Button'
import { MmrHistoryDownloadDialog } from './MmrHistoryDownloadDialog'

const signed = (value: number): string =>
  value > 0 ? `+${value.toLocaleString()}` : value.toLocaleString()

const formatTimestamp = (value: string): string =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value)
  )

export function LeaderboardPage(): JSX.Element {
  const { t } = useTranslation()
  const discord = useCommunityLinks().find((link) => link.label === 'Discord')
  const leaderboard = useLeaderboardStore((state) => state.leaderboard)
  const scope = useLeaderboardStore((state) => state.scope)
  const status = useLeaderboardStore((state) => state.status)
  const playerCountryCode = useLeaderboardStore((state) => state.playerCountryCode)
  const load = useLeaderboardStore((state) => state.load)
  const view = useLeaderboardStore((state) => state.view)
  const setView = useLeaderboardStore((state) => state.setView)
  const history = useLeaderboardStore((state) => state.history)
  const historyStatus = useLeaderboardStore((state) => state.historyStatus)
  const loadHistory = useLeaderboardStore((state) => state.loadHistory)
  const openDownload = useLeaderboardStore((state) => state.openDownload)
  const historyAllowed = useLeaderboardStore((state) => state.historyAllowed)
  const loadHistoryAccess = useLeaderboardStore((state) => state.loadHistoryAccess)
  const [activeTab, setActiveTab] = useState<'global' | 'continental' | 'featured'>('global')
  const [featured, setFeatured] = useState<FeaturedRankedLadder | null>(null)
  const [featuredStatus, setFeaturedStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [now, setNow] = useState(serverClockNow)

  const openProfile = (playerId: string): void => {
    useProfileStore.getState().open(playerId)
  }

  useEffect(() => {
    void load()
    void loadHistoryAccess()
    void window.api.leaderboard
      .getFeaturedLadder()
      .then((result) => {
        setFeatured(result)
        setFeaturedStatus('ready')
      })
      .catch((error: unknown) => {
        console.error('[Leaderboard] failed to load featured ladder', error)
        setFeaturedStatus('error')
      })
  }, [load, loadHistoryAccess])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(serverClockNow()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const featuredVisible = useMemo(() => {
    if (!featured?.ladder) return false
    return (
      new Date(featured.ladder.publicFrom).getTime() <= now &&
      new Date(featured.ladder.publicUntil).getTime() > now
    )
  }, [featured, now])

  const visibleTab = activeTab === 'featured' && !featuredVisible ? 'global' : activeTab

  const switchScope = (nextScope: 'global' | 'continental' | 'featured'): void => {
    if (nextScope === 'featured') {
      if (featuredVisible) setActiveTab('featured')
      return
    }
    if (nextScope === 'continental' && !playerCountryCode) return
    setActiveTab(nextScope)
    if (nextScope !== scope) {
      void load(nextScope === 'continental' ? (playerCountryCode ?? undefined) : undefined)
    }
  }

  const currentPlayer = leaderboard?.currentPlayer ?? null
  const showCurrentPlayerOutsideTopTen = currentPlayer !== null && currentPlayer.rank > 10
  const displayedEntries = leaderboard
    ? showCurrentPlayerOutsideTopTen
      ? [...leaderboard.entries.slice(0, 9), currentPlayer]
      : leaderboard.entries
    : []

  const detailed = view === 'detailed'
  // Fixed widths keep the header and every row in the same columns.
  const gridColumns = detailed
    ? 'leaderboard-grid-detailed grid-cols-[2.5rem_minmax(0,1fr)_4rem_4rem_4rem] gap-2 sm:grid-cols-[3.5rem_minmax(0,1fr)_6rem_5rem_5rem] sm:gap-4'
    : 'grid-cols-[3.5rem_1fr_auto] gap-4'

  return (
    <main className="leaderboard-page min-h-[calc(100vh-4rem)] w-full p-5 text-white sm:min-h-[calc(100vh-5rem)] sm:p-10 mobile:p-3!">
      <header className="mx-auto flex max-w-3xl flex-wrap items-end justify-between gap-4 drop-shadow-[0_2px_5px_rgba(0,0,0,0.9)]">
        <div>
          <p className="text-xs font-bold tracking-[.2em] text-sky-400 uppercase">Rankings</p>
          <h1 className="mt-2 text-3xl font-semibold">
            {visibleTab === 'featured' && featured?.ladder ? featured.ladder.title : 'Leaderboard'}
          </h1>
          <p className="mt-2 text-sm text-neutral-200">
            {visibleTab === 'featured' && featured?.ladder
              ? (featured.ladder.description ?? `Eligible players for ${featured.ladder.title}`)
              : visibleTab === 'continental'
                ? 'Top players on your continent by matchmaking rating'
                : 'Top players worldwide by matchmaking rating'}
          </p>
        </div>
        {historyAllowed && activeTab !== 'featured' && (
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            <div role="group" aria-label={t('leaderboard.history.view')} className="flex">
              {(['summary', 'detailed'] as const).map((option) => (
                <Button
                  key={option}
                  variant={view === option ? 'tertiary' : 'secondary'}
                  className="h-9 px-3"
                  aria-pressed={view === option}
                  onClick={() => setView(option)}
                >
                  {t(`leaderboard.history.${option}`)}
                </Button>
              ))}
            </div>
            <Button variant="secondary" className="h-9 gap-2 px-3" onClick={openDownload}>
              <Download className="size-4" aria-hidden="true" />
              {t('leaderboard.history.download')}
            </Button>
          </div>
        )}
      </header>

      <TabList
        className="mx-auto mt-6 max-w-3xl"
        ariaLabel="Leaderboard scope"
        value={activeTab}
        items={[
          {
            value: 'global',
            label: 'Global',
            icon: <Globe2 className="size-4" aria-hidden="true" />
          },
          {
            value: 'continental',
            label: 'Continental',
            icon: <Map className="size-4" aria-hidden="true" />,
            disabled: !playerCountryCode,
            title: playerCountryCode
              ? 'Your continental leaderboard'
              : 'Set your country in your profile to unlock continental rankings'
          },
          ...(featuredVisible && featured?.ladder
            ? [
                {
                  value: 'featured' as const,
                  label: featured.ladder.title,
                  icon: <Trophy className="size-4" aria-hidden="true" />,
                  title: featured.ladder.description ?? featured.ladder.rewardText ?? 'Challenge'
                }
              ]
            : [])
        ]}
        onChange={switchScope}
      />

      <MmrHistoryDownloadDialog />

      {!playerCountryCode && activeTab === 'global' && leaderboard && (
        <p className="mx-auto mt-3 max-w-3xl text-xs text-neutral-500">
          Set your country in your profile to unlock the continental leaderboard.
        </p>
      )}

      {activeTab === 'featured' && featuredStatus === 'loading' && (
        <p className="py-16 text-center text-sm text-neutral-400">Loading challenge leaderboard…</p>
      )}
      {activeTab === 'featured' && featuredStatus === 'error' && (
        <p className="py-16 text-center text-sm text-rose-300">
          Could not load the challenge leaderboard right now.
        </p>
      )}
      {activeTab === 'featured' && featuredVisible && featured?.ladder && (
        <section className="mx-auto mt-8 max-w-3xl overflow-hidden border border-amber-300/20 bg-neutral-900/90">
          <header className="border-b border-white/10 px-5 py-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold tracking-[.18em] text-amber-300 uppercase">
                  Ranked challenge
                </p>
                {featured.ladder.rewardText && (
                  <p className="mt-1 text-sm font-semibold text-amber-200">
                    {featured.ladder.rewardText}
                  </p>
                )}
              </div>
              <div className="text-right text-xs text-neutral-400">
                <p>Minimum {featured.ladder.minimumGames} ranked games</p>
                <p>Ends {formatTimestamp(featured.ladder.endsAt)}</p>
              </div>
            </div>
          </header>
          {discord && (
            <div className="border-b border-white/10 px-5 py-4 text-sm text-neutral-300">
              <a
                className="font-semibold text-sky-300 underline decoration-sky-300/50 underline-offset-4 hover:text-sky-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
                href={discord.href}
                target="_blank"
                rel="noreferrer"
              >
                {t('leaderboard.discordRequirement')}
              </a>
            </div>
          )}
          <div className="leaderboard-grid leaderboard-grid-featured grid grid-cols-[3.5rem_1fr_auto_auto] gap-4 border-b border-white/10 px-5 py-3 text-xs font-semibold tracking-wider text-neutral-500 uppercase">
            <span>Rank</span>
            <span>Player</span>
            <span>Games</span>
            <span>MMR</span>
          </div>
          {featured.entries.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-neutral-400">
              No players have met the eligibility requirement yet.
            </p>
          ) : (
            featured.entries.map((entry) => (
              <div
                key={entry.playerId}
                className="leaderboard-grid leaderboard-grid-featured leaderboard-row grid grid-cols-[3.5rem_1fr_auto_auto] items-center gap-4 border-b border-white/5 px-5 py-4 last:border-b-0"
              >
                <span
                  data-rank={entry.rank}
                  className="leaderboard-placement leaderboard-rank flex size-8 items-center justify-center rounded-full bg-white/5 text-sm font-bold text-neutral-300"
                >
                  {entry.rank <= 3 ? (
                    <Trophy className="size-4" aria-label={`Rank ${entry.rank}`} />
                  ) : (
                    entry.rank
                  )}
                </span>
                <button
                  type="button"
                  className="leaderboard-player-link flex min-w-0 items-center gap-2 text-left font-medium hover:text-sky-300 focus-visible:outline-none focus-visible:text-sky-300"
                  onClick={() => openProfile(entry.playerId)}
                  title={`View ${entry.username}'s profile`}
                >
                  <span className="leaderboard-player-flag contents">
                    <CountryFlag code={entry.flagCountryCode} className="h-[1em] w-auto shrink-0" />
                  </span>
                  <span className="truncate">{entry.username}</span>
                </button>
                <span className="font-mono text-sm text-neutral-300">{entry.gamesPlayed}</span>
                <span className="font-mono text-sm font-semibold text-amber-200">
                  {entry.mmr.toLocaleString()}
                </span>
              </div>
            ))
          )}
          <footer className="border-t border-white/10 px-5 py-3 text-xs text-neutral-500">
            Updated {formatTimestamp(featured.generatedAt)} · Visible until{' '}
            {formatTimestamp(featured.ladder.publicUntil)}
          </footer>
        </section>
      )}

      {activeTab !== 'featured' && status === 'loading' && (
        <p className="py-16 text-center text-sm text-neutral-400">Loading leaderboard…</p>
      )}
      {activeTab !== 'featured' && status === 'error' && (
        <p className="py-16 text-center text-sm text-rose-300">
          Could not load the leaderboard right now.
        </p>
      )}
      {activeTab !== 'featured' && status === 'ready' && leaderboard && (
        <section className="mx-auto mt-8 max-w-3xl overflow-hidden border border-white/10 bg-neutral-900/90">
          <div
            className={`leaderboard-grid grid ${gridColumns} border-b border-white/10 px-5 py-3 text-xs font-semibold tracking-wider text-neutral-500 uppercase`}
          >
            <span>Rank</span>
            <span>Player</span>
            {detailed && (
              <>
                <span className="text-right">{t('leaderboard.history.old')}</span>
                <span className="text-right">{t('leaderboard.history.change')}</span>
              </>
            )}
            <span className={detailed ? 'text-right' : undefined}>MMR</span>
          </div>
          {displayedEntries.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-neutral-400">
              No ranked players yet.
            </p>
          ) : (
            displayedEntries.map((entry) => (
              <div
                key={entry.playerId}
                className={`leaderboard-grid leaderboard-row grid ${gridColumns} items-center border-b border-white/5 px-5 py-4 last:border-b-0`}
              >
                <span
                  data-rank={entry.rank}
                  className="leaderboard-placement leaderboard-rank flex size-8 items-center justify-center rounded-full bg-white/5 text-sm font-bold text-neutral-300"
                >
                  {entry.rank <= 3 ? (
                    <Trophy className="size-4" aria-label={`Rank ${entry.rank}`} />
                  ) : (
                    entry.rank
                  )}
                </span>
                <button
                  type="button"
                  className="leaderboard-player-link flex min-w-0 items-center gap-2 text-left font-medium hover:text-sky-300 focus-visible:outline-none focus-visible:text-sky-300"
                  onClick={() => openProfile(entry.playerId)}
                  title={`View ${entry.username}'s profile`}
                >
                  <span className="leaderboard-player-flag contents">
                    <CountryFlag code={entry.flagCountryCode} className="h-[1em] w-auto shrink-0" />
                  </span>
                  <span className="truncate">
                    {entry.username}
                    {currentPlayer?.playerId === entry.playerId && (
                      <span className="ml-2 text-[10px] font-bold tracking-wider text-sky-400 uppercase">
                        You
                      </span>
                    )}
                  </span>
                </button>
                {detailed &&
                  ((recent) => (
                    <>
                      <span className="text-right font-mono text-sm text-neutral-300">
                        {historyStatus === 'ready' && recent
                          ? recent.startMmr.toLocaleString()
                          : '—'}
                      </span>
                      <span
                        className={`text-right font-mono text-sm font-semibold ${
                          historyStatus !== 'ready' || !recent || recent.change === 0
                            ? 'text-neutral-400'
                            : recent.change > 0
                              ? 'text-emerald-300'
                              : 'text-rose-300'
                        }`}
                      >
                        {historyStatus !== 'ready' ? '—' : signed(recent?.change ?? 0)}
                      </span>
                    </>
                  ))(history[entry.playerId])}
                <span
                  className={`font-mono text-sm font-semibold text-sky-300 ${detailed ? 'text-right' : ''}`}
                >
                  {entry.mmr.toLocaleString()}
                </span>
              </div>
            ))
          )}
          <footer className="border-t border-white/10 px-5 py-3 text-xs text-neutral-500">
            Updated {formatTimestamp(leaderboard.generatedAt)} · Next refresh{' '}
            {formatTimestamp(leaderboard.refreshAt)}
            {detailed && (
              <p className="mt-1 flex min-h-5 items-center gap-2" role="status">
                {historyStatus === 'error' ? (
                  <>
                    <span className="text-rose-300">{t('leaderboard.history.loadError')}</span>
                    <button
                      type="button"
                      className="font-semibold text-sky-300 underline underline-offset-4 hover:text-sky-200 focus-visible:outline-2 focus-visible:outline-sky-300"
                      onClick={() => void loadHistory()}
                    >
                      {t('leaderboard.history.retry')}
                    </button>
                  </>
                ) : historyStatus === 'ready' ? (
                  t('leaderboard.history.note')
                ) : (
                  t('leaderboard.history.loading')
                )}
              </p>
            )}
          </footer>
        </section>
      )}
    </main>
  )
}
