import type { JSX, ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import type { AdminReviewStatus, AdminRiskLevel } from '../../../../shared/admin-demos'

/** A titled block of the review panel. */
export function ReviewSection({
  title,
  action,
  className,
  children
}: {
  title: string
  action?: ReactNode
  className?: string
  children: ReactNode
}): JSX.Element {
  return (
    <section className={twMerge('border border-white/10 bg-neutral-950/60 p-4', className)}>
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
        <h3 className="text-sm font-bold uppercase tracking-wide text-white/80">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

const levelClass: Record<AdminRiskLevel, string> = {
  LOW: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200',
  ELEVATED: 'border-sky-400/40 bg-sky-400/10 text-sky-200',
  HIGH: 'border-amber-400/50 bg-amber-400/15 text-amber-200',
  CRITICAL: 'border-red-400/50 bg-red-500/15 text-red-200'
}
const statusClass: Record<AdminReviewStatus | 'NONE', string> = {
  CLEARED: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200',
  WATCH: 'border-amber-400/50 bg-amber-400/15 text-amber-200',
  CHEATING: 'border-red-400/50 bg-red-500/15 text-red-200',
  NONE: 'border-white/15 text-white/60'
}

export function Tag({
  tone,
  className,
  children
}: {
  tone: AdminRiskLevel | AdminReviewStatus | 'NONE'
  className?: string
  children: ReactNode
}): JSX.Element {
  const toneClass =
    tone in levelClass
      ? levelClass[tone as AdminRiskLevel]
      : statusClass[tone as AdminReviewStatus | 'NONE']
  return (
    <span
      className={twMerge(
        'inline-flex h-6 items-center border px-2 text-xs font-semibold',
        toneClass,
        className
      )}
    >
      {children}
    </span>
  )
}
