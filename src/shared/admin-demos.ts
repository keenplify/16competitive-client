import type { ReplayDemo } from './replay-viewer'

export interface AdminDemo {
  id: string
  matchId: string
  username: string
  status: string
  requestedAt: string
  sizeBytes: number | null
}
export interface AdminDemoList {
  recordings: AdminDemo[]
  hasMore: boolean
}

// Review queue: the backend's anti-cheat review list (/admin/anti-cheat/players),
// in the order the admin portal shows it, reduced to what a decision needs.
export const ADMIN_REVIEW_STATUSES = ['CLEARED', 'WATCH', 'CHEATING'] as const
export type AdminReviewStatus = (typeof ADMIN_REVIEW_STATUSES)[number]
export type AdminRiskLevel = 'LOW' | 'ELEVATED' | 'HIGH' | 'CRITICAL'
export interface AdminReviewSummary {
  score: number
  level: AdminRiskLevel
  suspiciousMatchCount: number
  observationCount: number
  reportCount: number
  distinctReporterCount: number
  latestActivityAt: string | null
  contributions: Array<{ code: string; matchCount: number; points: number }>
  reviewPool: { restricted: boolean; score: number; threshold: number } | null
  review: { status: AdminReviewStatus; note: string | null; reviewedAt: string } | null
}
export interface AdminReviewRow {
  id: string
  username: string
  antiCheat: AdminReviewSummary
}
export interface AdminReviewFilters {
  page: number
  scoredOnly: boolean
  showCleared: boolean
  search: string
}
export interface AdminReviewList {
  players: AdminReviewRow[]
  page: number
  totalPages: number
  total: number
}
export interface AdminReviewRecording {
  id: string
  matchId: string
  status: 'PENDING' | 'RECORDING' | 'READY' | 'FAILED'
  triggerScore: number
  sizeBytes: number | null
  requestedAt: string
  error: string | null
}
export interface AdminReviewReport {
  id: string
  matchId: string
  reporterUsername: string
  reason: string
  description: string
  round: number
  createdAt: string
}
export interface AdminReviewSignal {
  code: string
  severity: 'info' | 'warning' | 'high'
  occurrences: number
  latestAt: string
  detail: string | null
}
export interface AdminReviewDetail {
  player: { id: string; username: string }
  antiCheat: AdminReviewSummary
  ban: {
    reason: string
    signatureCode: string
    offenseCount: number
    permanent: boolean
    bannedAt: string
    expiresAt: string | null
    revokedAt: string | null
    /** Still in force when the detail was fetched. */
    active: boolean
  } | null
  recordings: AdminReviewRecording[]
  reports: AdminReviewReport[]
  signals: AdminReviewSignal[]
  history: Array<{
    id: string
    status: AdminReviewStatus
    note: string | null
    reviewerUsername: string
    reviewedAt: string
  }>
}

export interface AdminDemosApi {
  list(page: number): Promise<AdminDemoList | null>
  /** Opens the recording in the administrator's own Counter-Strike. */
  watch(id: string): Promise<void>
  /** The recording for the in-app replay viewer. Rejects with a MATCH_DEMO_* code. */
  replay(id: string): Promise<ReplayDemo>
  /** Null when the signed-in player is not an administrator. */
  reviewList(filters: AdminReviewFilters): Promise<AdminReviewList | null>
  reviewDetail(playerId: string): Promise<AdminReviewDetail>
  decide(playerId: string, status: AdminReviewStatus, note: string): Promise<void>
  reverseBan(playerId: string, note: string): Promise<void>
}
export const ADMIN_DEMO_CHANNELS = {
  list: 'admin-demos:list',
  watch: 'admin-demos:watch',
  replay: 'admin-demos:replay',
  reviewList: 'admin-demos:review-list',
  reviewDetail: 'admin-demos:review-detail',
  decide: 'admin-demos:decide',
  reverseBan: 'admin-demos:reverse-ban'
} as const
