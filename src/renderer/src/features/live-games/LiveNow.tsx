import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { ChevronDown, Radio } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { RECENT_PAGE, type LiveGame, type RecentGame } from '../../../../shared/live-watch'
import { useTranslation } from '../i18n/i18n'
import { localMapPreviews } from '../matchmaking/map-previews'
import { useMatchmakingStore } from '../matchmaking/matchmaking.store'
import { regionLabel } from '../matchmaking/region-label'
import { useProfileModeLabel } from '../profile/useProfileModeLabel'
import { useReplayViewerStore } from '../replay-viewer/replay-viewer.store'
import { shownRecentGames, useLiveGamesStore } from './live-games.store'

const SECTION_ID = 'live-now'
/** The wait between two rows of recent games, so they arrive one after another. */
const ROW_STAGGER_MS = 350

/** Which game a mode is played in; a name, so it is the same in every language. */
const gameName = (mode: string): string => (mode.startsWith('cs13') ? 'CS 1.3' : 'CS 1.6')

/**
 * A map's picture for a card: the one the service's map list gives, as the
 * Play page shows, or else the few that come with the app. A picture that
 * does not load gives way to the app's own, or to the plain card.
 */
function MapPicture({ map, lazy }: { map: string; lazy?: boolean }): JSX.Element | null {
  const listed = useMatchmakingStore(
    (state) => state.maps.find((entry) => entry.id === map)?.previewUrl ?? null
  )
  const own = localMapPreviews[map]
  const picture = listed ?? own
  if (!picture) return null
  return (
    <img
      key={picture}
      src={picture}
      alt=""
      loading={lazy ? 'lazy' : undefined}
      className="h-full w-full object-cover"
      draggable={false}
      onError={(event) => {
        event.currentTarget.onerror = null
        if (own && picture !== own) event.currentTarget.src = own
        else event.currentTarget.hidden = true
      }}
    />
  )
}

function GamePicture({
  map,
  picture,
  lazy
}: {
  map: string
  picture?: string | null
  lazy?: boolean
}): JSX.Element {
  const [failed, setFailed] = useState<string>()
  if (!picture || picture === failed) return <MapPicture map={map} lazy={lazy} />
  return (
    <img
      key={picture}
      src={picture}
      alt=""
      className="h-full w-full object-cover"
      draggable={false}
      onError={() => setFailed(picture)}
    />
  )
}

function GameTag({ mode }: { mode: string }): JSX.Element {
  return (
    <span className="mr-1.5 border border-white/20 px-1 text-[10px] font-semibold text-neutral-300">
      {gameName(mode)}
    </span>
  )
}

export function LiveBadge({ className }: { className?: string }): JSX.Element {
  const { t } = useTranslation()
  return (
    <span
      className={twMerge(
        'flex shrink-0 items-center gap-1 bg-red-600 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white uppercase',
        className
      )}
    >
      <Radio className="size-3" aria-hidden /> {t('live.badge')}
    </span>
  )
}

function LiveGameCard({ game }: { game: LiveGame }): JSX.Element {
  const { t } = useTranslation()
  const modeLabel = useProfileModeLabel()
  const card = useLiveGamesStore((state) => state.cards[game.id])
  const delaySeconds = useLiveGamesStore((state) => state.delaySeconds)
  const checkedAt = useLiveGamesStore((state) => state.checkedAt)
  const score = card?.score ?? null
  const started = game.startedAt ? Date.parse(game.startedAt) : NaN
  const minutes = Number.isFinite(started)
    ? Math.max(0, Math.round((checkedAt - started) / 60_000))
    : null
  return (
    <button
      type="button"
      onClick={() => void useReplayViewerStore.getState().openLive(game, delaySeconds)}
      className="group w-full rounded-none border border-white/15 bg-neutral-950/90 text-left transition hover:border-amber-300/70 focus-visible:border-amber-300 focus-visible:outline-none"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-neutral-900">
        <GamePicture map={game.map} picture={card?.picture} />
        <LiveBadge className="absolute top-1.5 left-1.5" />
        <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm font-semibold text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
          {t('live.watch')}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 px-2.5 pt-2">
        <span className="truncate text-sm font-semibold text-white">{game.map}</span>
        {/* Always the same width, so the score arriving moves nothing. */}
        <span
          className="w-14 shrink-0 text-right text-sm font-semibold tabular-nums"
          aria-label={score ? t('live.score', { ct: score.ct, t: score.t }) : undefined}
        >
          {score && (
            <>
              <span className="text-sky-300">{score.ct}</span>
              <span className="px-1 text-neutral-500">:</span>
              <span className="text-amber-300">{score.t}</span>
            </>
          )}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 px-2.5 pt-0.5 pb-2 text-[11px] text-neutral-400">
        <span className="truncate">
          <GameTag mode={game.mode} />
          {modeLabel(game.mode)}
          {game.averageMmr !== null && (
            <span className="text-amber-200"> · {t('live.avgMmr', { mmr: game.averageMmr })}</span>
          )}
        </span>
        <span className="shrink-0 tabular-nums">
          {regionLabel(game.region)}
          {minutes === null ? '' : ` · ${t('live.started', { minutes })}`}
        </span>
      </div>
    </button>
  )
}

/** A finished match: the same card without the live mark; a click plays its replay. */
function RecentGameCard({ game }: { game: RecentGame }): JSX.Element {
  const { t } = useTranslation()
  const modeLabel = useProfileModeLabel()
  const checkedAt = useLiveGamesStore((state) => state.checkedAt)
  const picture = useLiveGamesStore((state) => state.recentPictures[game.id])
  const minutes = Math.max(1, Math.round((checkedAt - Date.parse(game.completedAt)) / 60_000))
  const ago =
    minutes < 120
      ? t('live.minutesAgo', { count: minutes })
      : minutes < 48 * 60
        ? t('live.hoursAgo', { count: Math.round(minutes / 60) })
        : t('live.daysAgo', { count: Math.round(minutes / 1440) })
  return (
    <button
      type="button"
      onClick={() =>
        void useReplayViewerStore.getState().open(game.id, game.topPlayer ? [game.topPlayer] : [])
      }
      className="group w-full rounded-none border border-white/15 bg-neutral-950/90 text-left transition hover:border-amber-300/70 focus-visible:border-amber-300 focus-visible:outline-none"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-neutral-900">
        <GamePicture map={game.map} picture={picture} lazy />
        <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-sm font-semibold text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
          {t('live.watchReplay')}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 px-2.5 pt-2">
        <span className="truncate text-sm font-semibold text-white">{game.map}</span>
        <span
          className="w-14 shrink-0 text-right text-sm font-semibold text-neutral-200 tabular-nums"
          aria-label={
            game.score
              ? t('live.finalScore', { a: game.score.teamA, b: game.score.teamB })
              : undefined
          }
        >
          {game.score && (
            <>
              {game.score.teamA}
              <span className="px-1 text-neutral-500">:</span>
              {game.score.teamB}
            </>
          )}
        </span>
      </div>
      <div className="flex items-center justify-between gap-2 px-2.5 pt-0.5 pb-2 text-[11px] text-neutral-400">
        <span className="truncate">
          <GameTag mode={game.mode} />
          {modeLabel(game.mode)}
          {game.averageMmr !== null && (
            <span className="text-amber-200"> · {t('live.avgMmr', { mmr: game.averageMmr })}</span>
          )}
        </span>
        <span className="shrink-0 tabular-nums">
          {regionLabel(game.region)} · {ago}
        </span>
      </div>
    </button>
  )
}

/** Holds a card's place while its row is on the way, so nothing moves when it arrives. */
function CardPlaceholder(): JSX.Element {
  return (
    <div className="w-full border border-white/10 bg-neutral-950/90" aria-hidden>
      <div className="aspect-video w-full animate-pulse bg-neutral-900" />
      <div className="px-2.5 pt-2 pb-2">
        <div className="h-5" />
        <div className="h-[18px]" />
      </div>
    </div>
  )
}

/**
 * The tab at the bottom of the home view that says there are games to watch
 * below. It takes no room in the layout and shows only while there are some.
 */
export function LiveNowHint({ className }: { className?: string }): JSX.Element | null {
  const { t } = useTranslation()
  const live = useLiveGamesStore((state) => state.games.length)
  const count = useLiveGamesStore((state) => state.games.length + shownRecentGames(state).length)
  const start = useLiveGamesStore((state) => state.start)
  const stop = useLiveGamesStore((state) => state.stop)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    start()
    return stop
  }, [start, stop])
  useEffect(() => {
    const scroller = document.getElementById(SECTION_ID)?.parentElement
    if (!scroller) return
    const update = (): void => setScrolled(scroller.scrollTop > 40)
    update()
    scroller.addEventListener('scroll', update, { passive: true })
    return () => scroller.removeEventListener('scroll', update)
  }, [count])
  if (count === 0) return null
  return (
    <button
      type="button"
      onClick={() => document.getElementById(SECTION_ID)?.scrollIntoView({ behavior: 'smooth' })}
      className={twMerge(
        'absolute bottom-0 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 rounded-none border border-b-0 border-white/15 bg-neutral-950/90 px-5 pt-2 pb-1 text-xs font-semibold tracking-wide text-neutral-200 uppercase transition-opacity',
        scrolled ? 'pointer-events-none opacity-0' : 'opacity-100',
        className
      )}
    >
      <span className="flex items-center gap-2">
        {live > 0 && <span className="size-2 animate-pulse rounded-full bg-red-500" aria-hidden />}
        {/* Nothing live: the list is replays to watch. */}
        {t(live > 0 ? 'live.listTitle' : 'live.watch')}
        {live > 0 && ` · ${t('live.liveCount', { count: live })}`}
      </span>
      <ChevronDown className="size-4 animate-bounce text-neutral-400" aria-hidden />
    </button>
  )
}

/** Which game's matches the watch list shows; kept between launches. */
type WatchVersion = 'all' | 'cs16' | 'cs13'
const WATCH_VERSION_KEY = '16competitive:watch-list-game'
const savedWatchVersion = (): WatchVersion => {
  try {
    const saved = window.localStorage.getItem(WATCH_VERSION_KEY)
    return saved === 'cs16' || saved === 'cs13' ? saved : 'all'
  } catch {
    return 'all'
  }
}

/**
 * Games to watch, below the home view, three to a row: the matches being
 * played now first, then finished ones the service still holds or whose replay
 * is saved on this device. Older rows
 * are asked for one at a time as the end of the list scrolls into view.
 */
export function LiveNowSection({ className }: { className?: string }): JSX.Element | null {
  const { t } = useTranslation()
  const games = useLiveGamesStore((state) => state.games)
  const listed = useLiveGamesStore((state) => state.recent)
  const saved = useLiveGamesStore((state) => state.saved)
  const more = useLiveGamesStore((state) => state.recentNext)
  const recent = useMemo(
    () => shownRecentGames({ recent: listed, recentNext: more, saved }),
    [listed, more, saved]
  )
  const loading = useLiveGamesStore((state) => state.recentLoading)
  const delaySeconds = useLiveGamesStore((state) => state.delaySeconds)
  const end = useRef<HTMLDivElement>(null)
  const shown = games.length + recent.length
  // Which game's matches are listed; names, so they read the same in every language.
  const [version, setVersion] = useState<WatchVersion>(savedWatchVersion)
  const chooseVersion = (next: WatchVersion): void => {
    setVersion(next)
    try {
      window.localStorage.setItem(WATCH_VERSION_KEY, next)
    } catch {
      // Storage may be unavailable; the choice then lasts until the launcher closes.
    }
  }
  const listedHere = (mode: string): boolean =>
    version === 'all' || (version === 'cs13') === mode.startsWith('cs13')
  useEffect(() => {
    const mark = end.current
    if (!mark || !more) return
    let timer = 0
    // Each row that arrives runs this again, so rows keep coming one by one
    // for as long as the end of the list is still on screen.
    const observer = new IntersectionObserver(
      (entries) => {
        window.clearTimeout(timer)
        if (entries.some((entry) => entry.isIntersecting))
          timer = window.setTimeout(
            () => void useLiveGamesStore.getState().loadRecent(),
            ROW_STAGGER_MS
          )
      },
      { root: mark.closest('section')?.parentElement ?? null, rootMargin: '0px 0px 160px 0px' }
    )
    observer.observe(mark)
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
    }
  }, [more, listed.length])
  // The map list holds the pictures; the home view may be open before the Play page asked for it.
  useEffect(() => {
    const matchmaking = useMatchmakingStore.getState()
    if (shown > 0 && matchmaking.mapsStatus === 'idle') void matchmaking.loadMaps()
  }, [shown])
  // Nothing to watch: the home view ends where it always did.
  if (shown === 0) return <div id={SECTION_ID} />
  return (
    <section
      id={SECTION_ID}
      aria-label={t(games.length > 0 ? 'live.listTitle' : 'live.watch')}
      className={twMerge(
        'relative z-10 min-h-[calc(100vh-5rem)] shrink-0 border-t border-white/15 bg-neutral-950 px-6 pt-10 pb-16 mobile:px-3! mobile:pt-4! mobile:pb-6!',
        className
      )}
    >
      <div className="mx-auto max-w-6xl">
        <div className="mb-4 flex items-center justify-between gap-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-neutral-200 uppercase">
            {t(games.length > 0 ? 'live.listTitle' : 'live.watch')}
            {games.length > 0 && (
              <span className="font-normal normal-case text-neutral-500">
                · {t('live.liveCount', { count: games.length })} ·{' '}
                {t('live.delay', { minutes: Math.round(delaySeconds / 60) })}
              </span>
            )}
          </h2>
          <div
            className="flex shrink-0 border border-white/15"
            role="group"
            aria-label="Game version"
          >
            {(
              [
                ['all', 'All'],
                ['cs16', '1.6'],
                ['cs13', '1.3']
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={version === value}
                onClick={() => chooseVersion(value)}
                className={twMerge(
                  'cursor-pointer px-3 py-1 text-xs font-semibold tabular-nums text-neutral-400 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-cyan-300',
                  version === value && 'bg-white/15 text-white'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-4">
          {games
            .filter((game) => listedHere(game.mode))
            .map((game) => (
              <LiveGameCard key={game.id} game={game} />
            ))}
          {recent
            .filter((game) => listedHere(game.mode))
            .map((game) => (
              <RecentGameCard key={game.id} game={game} />
            ))}
          {loading &&
            Array.from({ length: RECENT_PAGE }, (_, index) => <CardPlaceholder key={index} />)}
        </div>
        <div ref={end} className="h-px" />
      </div>
    </section>
  )
}
