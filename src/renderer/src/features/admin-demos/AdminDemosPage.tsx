import type { JSX } from 'react'
import { LoaderCircle, RefreshCw } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { useTranslation } from '../i18n/i18n'
import { useAdminDemosStore } from './admin-demos.store'
import { ReviewDetailPanel } from './ReviewDetail'
import { ReviewQueue } from './ReviewQueue'

/** Demo review for administrators: the anti-cheat queue, each player's evidence and demos, and the decision. */
export function AdminDemosPage(): JSX.Element {
  const { t } = useTranslation()
  const { allowed, loading, error, load } = useAdminDemosStore()
  return (
    <section className="admin-demos-page mx-auto max-w-7xl space-y-4 p-6 text-white">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          <h1 className="text-2xl font-bold">{t('adminReview.title')}</h1>
          <p className="mt-1 text-sm text-white/60">{t('adminReview.intro')}</p>
        </div>
        <Button
          variant="secondary"
          className="w-36 gap-2"
          disabled={loading}
          onClick={() => void load()}
        >
          {loading ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCw className="size-4" aria-hidden="true" />
          )}
          {t('adminReview.refresh')}
        </Button>
      </header>
      {/* Reserved line so an error never pushes the review down. */}
      <p role="alert" className="min-h-5 text-sm text-red-300">
        {error}
      </p>
      {!allowed ? (
        <p className="text-white/70">
          {loading ? t('adminReview.loading') : t('adminReview.noAccess')}
        </p>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[22rem_1fr]">
          {/* As tall as the screen below the page header; the list scrolls inside it. */}
          <div className="h-[70vh] lg:sticky lg:top-24 lg:h-[calc(100vh-16rem)]">
            <ReviewQueue />
          </div>
          <ReviewDetailPanel />
        </div>
      )}
    </section>
  )
}
