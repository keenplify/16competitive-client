import { useEffect, useState, type JSX } from 'react'
import { ChevronDown, Radio } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import type { LiveGame } from '../../../../shared/live-watch'
import { useTranslation } from '../i18n/i18n'
import { localMapPreviews } from '../matchmaking/map-previews'
import { regionLabel } from '../matchmaking/region-label'
import { useProfileModeLabel } from '../profile/useProfileModeLabel'
import { useReplayViewerStore } from '../replay-viewer/replay-viewer.store'
import { useLiveGamesStore } from './live-games.store'

const SECTION_ID = 'live-now'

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
  const picture = card?.picture ?? localMapPreviews[game.map]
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
        {picture && (
          <img src={picture} alt="" className="h-full w-full object-cover" draggable={false} />
        )}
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

/**
 * The tab at the bottom of the home view that says matches are live below.
 * It takes no room in the layout and shows only while there is something to watch.
 */
export function LiveNowHint({ className }: { className?: string }): JSX.Element | null {
  const { t } = useTranslation()
  const count = useLiveGamesStore((state) => state.games.length)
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
        <span className="size-2 animate-pulse rounded-full bg-red-500" aria-hidden />
        {t('live.title')} · {t('live.games', { count })}
      </span>
      <ChevronDown className="size-4 animate-bounce text-neutral-400" aria-hidden />
    </button>
  )
}

/** Matches being played now, below the home view; a click watches one. */
export function LiveNowSection({ className }: { className?: string }): JSX.Element | null {
  const { t } = useTranslation()
  const games = useLiveGamesStore((state) => state.games)
  const delaySeconds = useLiveGamesStore((state) => state.delaySeconds)
  // Nothing live: the home view ends where it always did.
  if (games.length === 0) return <div id={SECTION_ID} />
  return (
    <section
      id={SECTION_ID}
      aria-label={t('live.title')}
      className={twMerge(
        'relative z-10 min-h-[calc(100vh-5rem)] shrink-0 border-t border-white/15 bg-neutral-950 px-6 pt-10 pb-16',
        className
      )}
    >
      <div className="mx-auto max-w-6xl">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold tracking-wide text-neutral-200 uppercase">
          <span className="size-2 animate-pulse rounded-full bg-red-500" aria-hidden />
          {t('live.title')} · {t('live.games', { count: games.length })}
          <span className="font-normal normal-case text-neutral-500">
            · {t('live.delay', { minutes: Math.round(delaySeconds / 60) })}
          </span>
        </h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {games.map((game) => (
            <LiveGameCard key={game.id} game={game} />
          ))}
        </div>
      </div>
    </section>
  )
}
