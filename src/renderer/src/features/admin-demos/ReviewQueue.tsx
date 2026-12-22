import { useState, type FormEvent, type JSX } from 'react'
import { twMerge } from 'tailwind-merge'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/TextField'
import { useTranslation } from '../i18n/i18n'
import { useAdminDemosStore } from './admin-demos.store'
import { Tag } from './review-parts'
import { levelKey, statusKey } from './review-format'

/** The review list: same filters, defaults and order as the admin portal's anti-cheat review. */
export function ReviewQueue(): JSX.Element {
  const { t } = useTranslation()
  const { rows, filters, total, totalPages, loading, selectedId, load, select } =
    useAdminDemosStore()
  // The typed search is local until submitted.
  const [draft, setDraft] = useState(filters.search)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    void load({ page: 1, search: draft.trim() })
  }
  return (
    <aside className="flex h-full min-h-0 flex-col gap-3">
      <form onSubmit={submit} className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            label={t('adminReview.search')}
            value={draft}
            maxLength={100}
            onChange={(event) => setDraft(event.target.value)}
          />
        </div>
        <Button type="submit" variant="secondary" disabled={loading}>
          {t('adminReview.searchButton')}
        </Button>
      </form>
      <div className="flex flex-col gap-1 text-sm text-white/70">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-amber-400"
            checked={filters.scoredOnly}
            onChange={(event) => void load({ page: 1, scoredOnly: event.target.checked })}
          />
          {t('adminReview.scoredOnly')}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-amber-400"
            checked={filters.showCleared}
            onChange={(event) => void load({ page: 1, showCleared: event.target.checked })}
          />
          {t('adminReview.showCleared')}
        </label>
      </div>
      <ol
        aria-busy={loading}
        aria-label={t('adminReview.queue')}
        className={twMerge(
          'min-h-0 flex-1 space-y-1 overflow-y-auto pr-1 transition-opacity',
          loading && 'opacity-50'
        )}
      >
        {!rows.length && !loading && (
          <li className="p-3 text-sm text-white/60">{t('adminReview.empty')}</li>
        )}
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              onClick={() => void select(row.id)}
              aria-current={row.id === selectedId}
              className={twMerge(
                'grid w-full grid-cols-[3rem_1fr] items-center gap-3 border border-white/10 bg-neutral-950/50 p-3 text-left hover:border-white/30 focus-visible:outline-2 focus-visible:outline-amber-300',
                row.id === selectedId && 'border-amber-400/70 bg-amber-400/10'
              )}
            >
              <span className="text-center text-2xl font-bold tabular-nums">
                {row.antiCheat.score}
              </span>
              <span className="min-w-0">
                <span className="block truncate font-semibold">{row.username}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  <Tag tone={row.antiCheat.level}>{t(levelKey(row.antiCheat.level))}</Tag>
                  <Tag tone={row.antiCheat.review?.status ?? 'NONE'}>
                    {t(statusKey(row.antiCheat.review?.status ?? null))}
                  </Tag>
                  {row.antiCheat.reportCount > 0 && (
                    <Tag tone="NONE">
                      {t('adminReview.reportTag', { count: row.antiCheat.reportCount })}
                    </Tag>
                  )}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div className="flex items-center justify-between gap-2 text-sm text-white/60">
        <Button
          variant="secondary"
          disabled={filters.page <= 1 || loading}
          onClick={() => void load({ page: filters.page - 1 })}
        >
          {t('adminReview.previous')}
        </Button>
        <span className="text-center">
          {t('adminReview.page', { page: filters.page, pages: totalPages, total })}
        </span>
        <Button
          variant="secondary"
          disabled={filters.page >= totalPages || loading}
          onClick={() => void load({ page: filters.page + 1 })}
        >
          {t('adminReview.next')}
        </Button>
      </div>
    </aside>
  )
}
