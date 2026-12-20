import { getSessionToken } from './auth'
import { API_BASE_URL } from './config'
import {
  ADMIN_REVIEW_STATUSES,
  type AdminReviewDetail,
  type AdminReviewList,
  type AdminReviewRecording,
  type AdminReviewSignal,
  type AdminReviewStatus,
  type AdminReviewSummary,
  type AdminRiskLevel
} from '../shared/admin-demos'

// The launcher's review screen reads the same admin endpoints as the admin
// portal's anti-cheat review. The API enforces administrator access on every
// call; responses are reduced to plain, bounded values before the renderer sees them.
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
type Json = Record<string, unknown>
const object = (value: unknown): value is Json =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown, max = 2000): string =>
  typeof value === 'string' ? value.slice(0, max) : ''
const optionalText = (value: unknown, max = 2000): string | null =>
  typeof value === 'string' ? value.slice(0, max) : null
const count = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0
const date = (value: unknown): string | null =>
  typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null
const id = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || !uuid.test(value)) throw new Error(`Invalid ${label}`)
  return value
}
const levels: readonly AdminRiskLevel[] = ['LOW', 'ELEVATED', 'HIGH', 'CRITICAL']
const reviewStatus = (value: unknown): AdminReviewStatus | null =>
  ADMIN_REVIEW_STATUSES.find((status) => status === value) ?? null

async function call(
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<Response> {
  const token = getSessionToken()
  if (!token) throw new Error('Sign in first.')
  return fetch(new URL(path, API_BASE_URL), {
    method: init.method ?? 'GET',
    headers: {
      authorization: `Bearer ${token}`,
      ...(init.body === undefined ? {} : { 'content-type': 'application/json' })
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  })
}
async function json(response: Response, failure: string): Promise<Json> {
  if (!response.ok) throw new Error(`${failure} (${response.status}).`)
  const data: unknown = await response.json()
  if (!object(data)) throw new Error(`${failure}: invalid response.`)
  return data
}

export function summary(value: unknown): AdminReviewSummary {
  const source = object(value) ? value : {}
  const level = levels.find((candidate) => candidate === source.level) ?? 'LOW'
  const pool = object(source.reviewPool) ? source.reviewPool : null
  const review = object(source.review) ? source.review : null
  const status = review ? reviewStatus(review.status) : null
  return {
    score: Math.min(100, count(source.score)),
    level,
    suspiciousMatchCount: count(source.suspiciousMatchCount),
    observationCount: count(source.observationCount),
    reportCount: count(source.reportCount),
    distinctReporterCount: count(source.distinctReporterCount),
    latestActivityAt: date(source.latestActivityAt),
    contributions: (Array.isArray(source.contributions) ? source.contributions : [])
      .filter(object)
      .slice(0, 30)
      .map((row) => ({
        code: text(row.code, 80),
        matchCount: count(row.matchCount),
        points: count(row.points)
      })),
    reviewPool: pool
      ? {
          restricted: pool.restricted === true,
          score: count(pool.score),
          threshold: count(pool.threshold)
        }
      : null,
    review:
      review && status
        ? {
            status,
            note: optionalText(review.note, 500),
            reviewedAt: date(review.reviewedAt) ?? ''
          }
        : null
  }
}

export async function listAdminReview(filters: unknown): Promise<AdminReviewList | null> {
  if (!object(filters)) throw new Error('Invalid filters')
  const page = filters.page
  if (!Number.isInteger(page) || Number(page) < 1 || Number(page) > 100000)
    throw new Error('Invalid page')
  const search = typeof filters.search === 'string' ? filters.search.trim().slice(0, 100) : ''
  const params = new URLSearchParams({
    page: String(page),
    pageSize: '25',
    scoredOnly: String(filters.scoredOnly !== false),
    showCleared: String(filters.showCleared === true),
    ...(search ? { search } : {})
  })
  const response = await call(`/admin/anti-cheat/players?${params}`)
  if (response.status === 403) return null
  const data = await json(response, 'Could not load the review queue')
  if (!Array.isArray(data.players) || data.players.length > 100 || !object(data.pagination))
    throw new Error('Could not load the review queue: invalid response.')
  return {
    players: data.players.filter(object).map((row) => ({
      id: id(row.id, 'player'),
      username: text(row.username, 64),
      antiCheat: summary(row.antiCheat)
    })),
    page: Math.max(1, count(data.pagination.page)),
    totalPages: Math.max(1, count(data.pagination.totalPages)),
    total: count(data.pagination.total)
  }
}

const recordingStatuses: readonly AdminReviewRecording['status'][] = [
  'PENDING',
  'RECORDING',
  'READY',
  'FAILED'
]
const severities: readonly AdminReviewSignal['severity'][] = ['info', 'warning', 'high']

/** Groups every observation's signals by code, most serious and most frequent first. */
export function groupSignals(observations: unknown): AdminReviewSignal[] {
  const grouped = new Map<string, AdminReviewSignal>()
  for (const observation of Array.isArray(observations) ? observations.filter(object) : []) {
    const observedAt = date(observation.observedAt) ?? ''
    for (const signal of Array.isArray(observation.signals)
      ? observation.signals.filter(object)
      : []) {
      const code = text(signal.code, 80)
      // Loaded-DLL inventory is not evidence by itself; the admin portal hides it too.
      if (!code || code === 'HL_INJECTED_DLL') continue
      const severity = severities.find((value) => value === signal.severity) ?? 'info'
      const existing = grouped.get(code)
      if (existing) {
        existing.occurrences++
        if (severities.indexOf(severity) > severities.indexOf(existing.severity))
          existing.severity = severity
        if (observedAt > existing.latestAt) existing.latestAt = observedAt
        existing.detail ??= optionalText(signal.detail, 300)
      } else {
        grouped.set(code, {
          code,
          severity,
          occurrences: 1,
          latestAt: observedAt,
          detail: optionalText(signal.detail, 300)
        })
      }
    }
  }
  return [...grouped.values()]
    .sort(
      (a, b) =>
        severities.indexOf(b.severity) - severities.indexOf(a.severity) ||
        b.occurrences - a.occurrences
    )
    .slice(0, 40)
}

export async function getAdminReview(playerId: unknown): Promise<AdminReviewDetail> {
  const player = id(playerId, 'player')
  const data = await json(
    await call(`/admin/anti-cheat/players/${player}`),
    'Could not load the player'
  )
  const enforcement = object(data.enforcement) ? data.enforcement : {}
  const ban = object(enforcement.ban) ? enforcement.ban : null
  return {
    player: { id: player, username: text(object(data.player) ? data.player.username : '', 64) },
    antiCheat: summary(data.antiCheat),
    ban: ban
      ? {
          reason: text(ban.reason, 500),
          signatureCode: text(ban.signatureCode, 80),
          offenseCount: count(ban.offenseCount),
          permanent: ban.permanent === true,
          bannedAt: date(ban.bannedAt) ?? '',
          expiresAt: date(ban.expiresAt),
          revokedAt: date(ban.revokedAt),
          active:
            !date(ban.revokedAt) &&
            (ban.permanent === true ||
              !date(ban.expiresAt) ||
              Date.parse(String(ban.expiresAt)) > Date.now())
        }
      : null,
    recordings: (Array.isArray(enforcement.recordings) ? enforcement.recordings : [])
      .filter(object)
      .slice(0, 50)
      .map((row) => ({
        id: id(row.id, 'recording'),
        matchId: id(row.matchId, 'match'),
        status: recordingStatuses.find((status) => status === row.status) ?? 'FAILED',
        triggerScore: Math.min(100, count(row.triggerScore)),
        sizeBytes: typeof row.sizeBytes === 'number' ? count(row.sizeBytes) : null,
        requestedAt: date(row.requestedAt) ?? '',
        error: optionalText(row.error, 300)
      })),
    reports: (Array.isArray(data.reports) ? data.reports : [])
      .filter(object)
      .slice(0, 50)
      .map((row) => ({
        id: id(row.id, 'report'),
        matchId: id(row.matchId, 'match'),
        reporterUsername: text(row.reporterUsername, 64),
        reason: text(row.reason, 80),
        description: text(row.description, 1000),
        round: count(row.round),
        createdAt: date(row.createdAt) ?? ''
      })),
    signals: groupSignals(data.observations),
    history: (Array.isArray(data.reviewHistory) ? data.reviewHistory : [])
      .filter(object)
      .slice(0, 50)
      .flatMap((row) => {
        const status = reviewStatus(row.status)
        return status
          ? [
              {
                id: text(row.id, 64),
                status,
                note: optionalText(row.note, 500),
                reviewerUsername: text(row.reviewerUsername, 64),
                reviewedAt: date(row.reviewedAt) ?? ''
              }
            ]
          : []
      })
  }
}

const note = (value: unknown): string => {
  if (typeof value !== 'string' || value.length > 500) throw new Error('Invalid note')
  return value.trim()
}

export async function decideAdminReview(
  playerId: unknown,
  status: unknown,
  reviewNote: unknown
): Promise<void> {
  const player = id(playerId, 'player')
  const decision = reviewStatus(status)
  if (!decision) throw new Error('Invalid decision')
  const body = { status: decision, ...(note(reviewNote) ? { note: note(reviewNote) } : {}) }
  await json(
    await call(`/admin/anti-cheat/players/${player}/review`, { method: 'PUT', body }),
    'Could not save the decision'
  )
}

export async function reverseAdminBan(playerId: unknown, reviewNote: unknown): Promise<void> {
  const player = id(playerId, 'player')
  const body = note(reviewNote) ? { note: note(reviewNote) } : {}
  await json(
    await call(`/admin/anti-cheat/players/${player}/reverse-ban`, { method: 'POST', body }),
    'Could not reverse the ban'
  )
}
