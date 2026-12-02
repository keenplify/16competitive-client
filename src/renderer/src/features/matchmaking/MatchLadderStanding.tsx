import '../leaderboard/leaderboard-placement.css'
import { Trophy } from 'lucide-react'
import type { CSSProperties } from 'react'
import type { MatchStanding } from '../../../../shared/leaderboard'
import './match-ladder-standing.css'
import { useTranslation } from '../i18n/i18n'

export function MatchLadderStanding({ standing, playerId }: { standing: MatchStanding; playerId: string }) {
  const { t, language } = useTranslation()
  const own = standing.entries.find((row) => row.playerId === playerId)
  if (!own) return null
  const delta = own.previousRank === null ? 0 : own.previousRank - own.rank
  const leaders = standing.entries.filter((row) => row.rank <= 10)
  const outgoing = standing.entries.filter(
    (row) => row.rank > 10 && row.previousRank !== null && row.previousRank <= 10
  )
  const counter = delta !== 0 && (
    <span className="shrink-0 font-bold tabular-nums">
      <span className="sr-only">
        #{own.previousRank} → #{own.rank}
      </span>
      <span aria-hidden="true" className="flex items-baseline gap-2">
        <span className="text-sm text-neutral-300">#{own.previousRank} →</span>
        <span
          className="match-standing-counter text-xl"
          style={{ '--rank-start': own.previousRank, '--rank-end': own.rank } as CSSProperties}
        />
      </span>
    </span>
  )
  return (
    <section
      aria-label={standing.title}
      data-standing-rank={own.rank}
      data-previous-rank={own.previousRank ?? undefined}
      style={{ '--travel-time': `${740 + Math.min(Math.abs(delta), 24) * 24}ms` } as CSSProperties}
      className="mx-auto my-4 max-w-md border border-white/15 bg-neutral-950/90 text-left"
    >
      <header className="flex items-center justify-between gap-2 border-b border-white/15 px-3 py-2">
        <h2 className="truncate text-sm font-semibold">{standing.title}</h2>
        {own.rank <= 10 && counter}
      </header>
      {(standing.endsAt || standing.description) && (
        <div className="space-y-1 border-b border-white/10 px-3 py-2 text-sm">
          {standing.endsAt && (
            <time className="font-semibold text-amber-200" dateTime={standing.endsAt}>
              {t('mission.ends', { time: new Intl.DateTimeFormat(language, {
                year: 'numeric', month: 'short', day: 'numeric',
                hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
              }).format(new Date(standing.endsAt)) })}
            </time>
          )}
          {standing.description && <p className="text-neutral-300">{standing.description}</p>}
        </div>
      )}
      <div className="relative isolate overflow-hidden">
        <ol>
          {leaders.map((row) => {
            const current = row.playerId === playerId
            const offset = row.previousRank === null ? 0 : Math.min(11, row.previousRank) - row.rank
            return (
              <li
                key={row.playerId}
                aria-current={current || undefined}
                className="flex h-8 items-center text-sm"
              >
                <span data-rank={row.rank} className="leaderboard-placement pointer-events-none absolute left-0 z-20 w-12 shrink-0 pl-3 tabular-nums text-neutral-300">
                  {row.rank <= 3 ? (
                    <>
                      <Trophy className="size-4" aria-hidden="true" />
                      <span className="sr-only">#{row.rank}</span>
                    </>
                  ) : (
                    `#${row.rank}`
                  )}
                </span>
                <span
                  style={
                    {
                      '--rank-offset': offset * 100 + '%',
                      '--rank-pull': Math.sign(offset) * 4 + 'px',
                      '--rank-settle': -Math.sign(offset) * 4 + 'px'
                    } as CSSProperties
                  }
                  data-motion={offset ? 'move' : row.previousRank === null ? 'enter' : undefined}
                  data-current={current || undefined}
                  className={`match-standing-row relative flex h-full min-w-0 flex-1 items-center pl-[3.75rem] pr-3 ${current ? 'z-10 bg-sky-950 font-bold text-sky-200' : 'bg-neutral-950 text-neutral-300'}`}
                >
                  <span className="truncate">{row.username}</span>
                  {current && delta !== 0 && (
                    <span className="ml-auto tabular-nums">
                      {delta > 0 ? '↑' : '↓'} {Math.abs(delta)}
                    </span>
                  )}
                </span>
              </li>
            )
          })}
        </ol>
        {outgoing.map((row) => (
          <span
            key={row.playerId}
            aria-hidden="true"
            className="match-standing-exit absolute inset-x-0 h-8 items-center bg-neutral-950 pl-[3.75rem] pr-3 text-sm text-neutral-300"
            style={
              {
                top: ((row.previousRank ?? 10) - 1) * 2 + 'rem',
                '--exit-distance': (11 - (row.previousRank ?? 10)) * 100 + '%'
              } as CSSProperties
            }
          >
            {row.username}
          </span>
        ))}
      </div>
      {own.rank > 10 && (
        <div data-rank-change={delta !== 0 || undefined} className="match-standing-personal flex h-12 items-center gap-3 border-t border-white/20 bg-sky-950 px-3 font-bold text-sky-200">
          <span className="truncate">{own.username}</span>
          {delta !== 0 && (
            <span className="text-sm tabular-nums">
              {delta > 0 ? '↑' : '↓'} {Math.abs(delta)}
            </span>
          )}
          <span className="ml-auto">{counter || <span>#{own.rank}</span>}</span>
        </div>
      )}
      {standing.rewardText && (
        <p className="border-t border-white/10 px-3 py-2 text-sm text-amber-200">{standing.rewardText}</p>
      )}
    </section>
  )
}
