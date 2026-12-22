import { useState, type JSX } from 'react'
import { LoaderCircle } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import type { AdminReviewDetail, AdminReviewStatus } from '../../../../shared/admin-demos'
import { Button } from '../../components/ui/Button'
import { ConfirmationDialog } from '../../components/ui/ConfirmationDialog'
import { TextAreaField } from '../../components/ui/TextAreaField'
import { useTranslation, type TranslationKey } from '../i18n/i18n'
import { useAdminDemosStore } from './admin-demos.store'
import { ReviewSection, Tag } from './review-parts'
import { formatDate, levelKey, statusKey } from './review-format'

type Confirm = 'ban' | 'reverse' | null

export function ReviewDetailPanel(): JSX.Element {
  const { t } = useTranslation()
  const { detail, detailLoading, selectedId } = useAdminDemosStore()
  if (!selectedId) return <p className="p-6 text-white/60">{t('adminReview.selectPlayer')}</p>
  if (!detail || detail.player.id !== selectedId)
    return (
      <div className="flex min-h-64 items-center justify-center" aria-busy={detailLoading}>
        <LoaderCircle
          className="size-6 animate-spin text-white/60"
          aria-label={t('adminReview.loading')}
        />
      </div>
    )
  return (
    <div
      className={twMerge('space-y-4 transition-opacity', detailLoading && 'opacity-60')}
      aria-busy={detailLoading}
    >
      <Summary detail={detail} />
      {/* Keyed per player so a half-typed note never carries over to the next case. */}
      <Decision key={detail.player.id} detail={detail} />
      <Demos detail={detail} />
      {detail.ban && <Enforcement detail={detail} />}
      <Signals detail={detail} />
      <Reports detail={detail} />
      <History detail={detail} />
    </div>
  )
}

function Summary({ detail }: { detail: AdminReviewDetail }): JSX.Element {
  const { t } = useTranslation()
  const ac = detail.antiCheat
  return (
    <ReviewSection title={t('adminReview.score')}>
      <div className="flex flex-wrap items-start gap-6">
        <div>
          <h2 className="text-2xl font-bold">{detail.player.username}</h2>
          <p className="text-5xl font-bold tabular-nums">
            {ac.score}
            <span className="text-xl text-white/50"> / 100</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            <Tag tone={ac.level}>{t(levelKey(ac.level))}</Tag>
            <Tag tone={ac.review?.status ?? 'NONE'}>{t(statusKey(ac.review?.status ?? null))}</Tag>
            {ac.reviewPool && (
              <Tag tone={ac.reviewPool.restricted ? 'HIGH' : 'LOW'}>
                {ac.reviewPool.restricted
                  ? t('adminReview.shadowPool', {
                      score: ac.reviewPool.score,
                      threshold: ac.reviewPool.threshold
                    })
                  : t('adminReview.normalPool')}
              </Tag>
            )}
          </div>
        </div>
        <div className="min-w-64 flex-1 space-y-1 text-sm text-white/80">
          <p>{t('adminReview.suspiciousMatches', { count: ac.suspiciousMatchCount })}</p>
          <p>{t('adminReview.observations', { count: ac.observationCount })}</p>
          <p>
            {t('adminReview.reportsCount', {
              count: ac.reportCount,
              reporters: ac.distinctReporterCount
            })}
          </p>
          <p>{t('adminReview.lastActivity', { date: formatDate(ac.latestActivityAt) })}</p>
          <p className="pt-2 font-semibold text-white">{t('adminReview.contributions')}</p>
          {ac.contributions.length ? (
            <ul className="flex flex-wrap gap-1">
              {ac.contributions.map((row) => (
                <li key={row.code} className="border border-white/10 px-2 py-0.5 font-mono text-xs">
                  {row.code} +{row.points}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-white/60">{t('adminReview.noContributions')}</p>
          )}
          <p className="pt-2 text-xs text-white/50">{t('adminReview.scoreNote')}</p>
        </div>
      </div>
    </ReviewSection>
  )
}

const decisions: Array<{
  status: AdminReviewStatus
  label: TranslationKey
  variant: 'secondary' | 'tertiary' | 'primary'
}> = [
  { status: 'CLEARED', label: 'adminReview.clear', variant: 'tertiary' },
  { status: 'WATCH', label: 'adminReview.watchDecision', variant: 'secondary' },
  { status: 'CHEATING', label: 'adminReview.cheating', variant: 'primary' }
]

function Decision({ detail }: { detail: AdminReviewDetail }): JSX.Element {
  const { t } = useTranslation()
  const { saving, decide } = useAdminDemosStore()
  // The note being typed and the open confirmation belong to this panel only.
  const [note, setNote] = useState('')
  const [pending, setPending] = useState<AdminReviewStatus | null>(null)
  const [confirm, setConfirm] = useState<Confirm>(null)
  const run = async (status: AdminReviewStatus) => {
    setPending(status)
    const saved = await decide(status, note)
    setPending(null)
    setConfirm(null)
    if (saved) setNote('')
  }
  const current = detail.antiCheat.review
  return (
    <ReviewSection
      title={t('adminReview.decision')}
      action={
        current && (
          <Tag tone={current.status}>
            {t('adminReview.current', { status: t(statusKey(current.status)) })}
          </Tag>
        )
      }
    >
      <TextAreaField
        label={t('adminReview.notes')}
        hint={t('adminReview.notesHint')}
        rows={3}
        maxLength={500}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {decisions.map((decision) => (
          <Button
            key={decision.status}
            variant={decision.variant}
            className={
              decision.status === 'CHEATING'
                ? 'bg-red-500 text-white hover:bg-red-400 disabled:bg-red-500/50'
                : undefined
            }
            disabled={saving}
            onClick={() =>
              decision.status === 'CHEATING' ? setConfirm('ban') : void run(decision.status)
            }
          >
            <span className="relative">
              <span className={pending === decision.status ? 'invisible' : undefined}>
                {t(decision.label)}
              </span>
              {pending === decision.status && (
                <LoaderCircle
                  className="absolute inset-0 m-auto size-4 animate-spin"
                  aria-label={t('adminReview.saving')}
                />
              )}
            </span>
          </Button>
        ))}
      </div>
      {confirm === 'ban' && (
        <ConfirmationDialog
          title={t('adminReview.confirmBanTitle', { player: detail.player.username })}
          description={t('adminReview.confirmBanText')}
          cancelLabel={t('adminReview.cancel')}
          confirmLabel={t('adminReview.confirmBan')}
          closeLabel={t('adminReview.close')}
          busy={saving}
          onClose={() => setConfirm(null)}
          onConfirm={() => void run('CHEATING')}
        />
      )}
    </ReviewSection>
  )
}

const recordingKey = (status: string): TranslationKey =>
  `adminReview.demoStatus.${status}` as TranslationKey

function Demos({ detail }: { detail: AdminReviewDetail }): JSX.Element {
  const { t } = useTranslation()
  const { watching, watch } = useAdminDemosStore()
  return (
    <ReviewSection title={t('adminReview.demos')}>
      {detail.recordings.length ? (
        <ul className="space-y-2">
          {detail.recordings.map((recording) => (
            <li
              key={recording.id}
              className="flex flex-wrap items-center justify-between gap-3 border border-white/10 p-3"
            >
              <div className="min-w-0 text-sm">
                <div className="flex items-center gap-2">
                  <Tag
                    tone={
                      recording.status === 'READY'
                        ? 'LOW'
                        : recording.status === 'FAILED'
                          ? 'CRITICAL'
                          : 'NONE'
                    }
                  >
                    {t(recordingKey(recording.status))}
                  </Tag>
                  <span className="truncate font-mono text-xs text-white/60">
                    {recording.matchId}
                  </span>
                </div>
                <p className="mt-1 text-white/70">
                  {formatDate(recording.requestedAt)} ·{' '}
                  {t('adminReview.demoTrigger', { score: recording.triggerScore })}
                  {recording.sizeBytes ? ` · ${(recording.sizeBytes / 1048576).toFixed(1)} MB` : ''}
                </p>
                {recording.error && <p className="text-xs text-red-300">{recording.error}</p>}
              </div>
              <Button
                className="w-40"
                disabled={recording.status !== 'READY' || !!watching}
                onClick={() => void watch(recording.id, recording.matchId)}
              >
                <span className="relative">
                  <span className={watching === recording.id ? 'invisible' : undefined}>
                    {t('adminReview.watch')}
                  </span>
                  {watching === recording.id && (
                    <LoaderCircle
                      className="absolute inset-0 m-auto size-4 animate-spin"
                      aria-label={t('adminReview.demoPreparing')}
                    />
                  )}
                </span>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-white/60">{t('adminReview.noDemos')}</p>
      )}
      <p className="mt-3 text-xs text-white/50">{t('adminReview.demoHint')}</p>
    </ReviewSection>
  )
}

function Enforcement({ detail }: { detail: AdminReviewDetail }): JSX.Element | null {
  const { t } = useTranslation()
  const { saving, reverseBan } = useAdminDemosStore()
  const [confirm, setConfirm] = useState<Confirm>(null)
  const ban = detail.ban
  if (!ban) return null
  const active = ban.active
  return (
    <ReviewSection
      title={t('adminReview.ban')}
      action={
        active && (
          <Button
            variant="secondary"
            className="h-8"
            disabled={saving}
            onClick={() => setConfirm('reverse')}
          >
            {t('adminReview.reverseBan')}
          </Button>
        )
      }
    >
      <div className="flex flex-wrap gap-1">
        <Tag tone={active ? 'CHEATING' : 'NONE'}>
          {t(
            active
              ? 'adminReview.banned'
              : ban.revokedAt
                ? 'adminReview.reversedBan'
                : 'adminReview.expiredBan'
          )}
        </Tag>
        <Tag tone="NONE">{t('adminReview.offense', { count: ban.offenseCount })}</Tag>
      </div>
      <p className="mt-2 text-sm">{t('adminReview.banReason', { reason: ban.reason })}</p>
      <p className="font-mono text-xs text-white/60">{ban.signatureCode}</p>
      <p className="text-sm text-white/70">
        {formatDate(ban.bannedAt)} →{' '}
        {ban.permanent ? t('adminReview.permanent') : formatDate(ban.expiresAt)}
      </p>
      {confirm === 'reverse' && (
        <ConfirmationDialog
          title={t('adminReview.confirmReverseTitle', { player: detail.player.username })}
          description={t('adminReview.confirmReverseText')}
          cancelLabel={t('adminReview.cancel')}
          confirmLabel={t('adminReview.reverseBan')}
          closeLabel={t('adminReview.close')}
          busy={saving}
          onClose={() => setConfirm(null)}
          onConfirm={() => void reverseBan('').then(() => setConfirm(null))}
        />
      )}
    </ReviewSection>
  )
}

function Signals({ detail }: { detail: AdminReviewDetail }): JSX.Element {
  const { t } = useTranslation()
  return (
    <ReviewSection title={t('adminReview.signals')}>
      {detail.signals.length ? (
        <ul className="space-y-1">
          {detail.signals.map((signal) => (
            <li key={signal.code} className="flex flex-wrap items-baseline gap-2 text-sm">
              <Tag
                tone={
                  signal.severity === 'high'
                    ? 'CRITICAL'
                    : signal.severity === 'warning'
                      ? 'HIGH'
                      : 'NONE'
                }
              >
                <span className="font-mono">{signal.code}</span>
              </Tag>
              <span className="text-white/60">
                {t('adminReview.signalCount', { count: signal.occurrences })} ·{' '}
                {formatDate(signal.latestAt)}
              </span>
              {signal.detail && (
                <span className="basis-full text-xs text-white/60">{signal.detail}</span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-white/60">{t('adminReview.noSignals')}</p>
      )}
    </ReviewSection>
  )
}

function Reports({ detail }: { detail: AdminReviewDetail }): JSX.Element {
  const { t } = useTranslation()
  return (
    <ReviewSection title={t('adminReview.reports')}>
      {detail.reports.length ? (
        <ul className="space-y-2">
          {detail.reports.map((report) => (
            <li key={report.id} className="border border-white/10 p-3 text-sm">
              <p className="font-semibold">{report.reason.replaceAll('_', ' ')}</p>
              <p className="text-white/60">
                {t('adminReview.reportBy', {
                  player: report.reporterUsername,
                  date: formatDate(report.createdAt),
                  round: report.round || '—'
                })}
              </p>
              {report.description && (
                <p className="mt-1 whitespace-pre-wrap">{report.description}</p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-white/60">{t('adminReview.noReports')}</p>
      )}
    </ReviewSection>
  )
}

function History({ detail }: { detail: AdminReviewDetail }): JSX.Element {
  const { t } = useTranslation()
  return (
    <ReviewSection title={t('adminReview.history')}>
      {detail.history.length ? (
        <ul className="space-y-1">
          {detail.history.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-2 text-sm">
              <Tag tone={row.status}>{t(statusKey(row.status))}</Tag>
              <span className="text-white/70">
                {t('adminReview.historyBy', {
                  player: row.reviewerUsername,
                  date: formatDate(row.reviewedAt)
                })}
              </span>
              {row.note && <span className="basis-full text-white/60">{row.note}</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-white/60">{t('adminReview.noHistory')}</p>
      )}
    </ReviewSection>
  )
}
