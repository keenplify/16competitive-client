import type { JSX } from 'react'
import { ChevronRight, Hourglass, TriangleAlert } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { useTranslation } from '../i18n/i18n'
import { latestUnfinishedManualOrder } from '../../../../shared/payments'
import { usePaymentsStore } from './payments.store'

/**
 * Leads back to the newest transfer top-up that still needs the sender name and
 * reference, or that waits for confirmation, in case its popup closed early.
 */
export function UnfinishedTopUpBanner({ className }: { className?: string }): JSX.Element | null {
  const { t, language } = useTranslation()
  const order = usePaymentsStore((state) => latestUnfinishedManualOrder(state.snapshot))
  const busy = usePaymentsStore((state) => state.busy)
  const resumeManual = usePaymentsStore((state) => state.resumeManual)
  if (!order) return null
  const awaiting = order.status === 'AWAITING_TRANSFER'
  const Icon = awaiting ? TriangleAlert : Hourglass
  const amount = new Intl.NumberFormat(language, {
    style: 'currency',
    currency: order.method.currency
  }).format(order.transferMinor / 100)
  return (
    <button
      type="button"
      disabled={busy}
      aria-haspopup="dialog"
      onClick={() => resumeManual(order.id)}
      className={twMerge(
        'flex w-full items-center gap-3 rounded-none border px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-60',
        awaiting
          ? 'border-amber-300/50 bg-amber-400/15 text-amber-100 hover:bg-amber-400/25 focus-visible:outline-amber-300'
          : 'border-sky-300/40 bg-sky-400/10 text-sky-100 hover:bg-sky-400/20 focus-visible:outline-sky-300',
        className
      )}
    >
      <Icon className="size-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold">
          {t(`payments.unfinished.${order.status}`)}
        </span>
        <span className="block truncate text-xs opacity-80">
          {t('payments.unfinished.summary', {
            amount,
            method: order.method.name,
            date: new Date(order.createdAt).toLocaleString(language)
          })}
        </span>
      </span>
      <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold">
        {t(`payments.unfinished.open.${order.status}`)}
        <ChevronRight className="size-4" aria-hidden="true" />
      </span>
    </button>
  )
}
