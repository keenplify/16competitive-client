import type { AdminReviewStatus, AdminRiskLevel } from '../../../../shared/admin-demos'
import type { TranslationKey } from '../i18n/i18n'

export const levelKey = (level: AdminRiskLevel): TranslationKey =>
  `adminReview.level.${level}` as TranslationKey
export const statusKey = (status: AdminReviewStatus | null): TranslationKey =>
  (status ? `adminReview.status.${status}` : 'adminReview.unreviewed') as TranslationKey

export const formatDate = (value: string | null): string =>
  value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : '—'
