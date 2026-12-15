/**
 * Why the server ended a search the player did not leave. OFFLINE_EXPIRED:
 * the player had no live connection for the server's offline limit.
 */
export const QUEUE_LEFT_REASONS = ['ADMIN_REMOVED', 'OFFLINE_EXPIRED'] as const
export type QueueLeftReason = (typeof QUEUE_LEFT_REASONS)[number]

export const isQueueLeftReason = (value: unknown): value is QueueLeftReason =>
  (QUEUE_LEFT_REASONS as readonly unknown[]).includes(value)

/**
 * Translation key of the notice for a search the server ended, or null when
 * the player left by choice. `requeued` is the server's late notice for a
 * player who is already searching again.
 */
export function queueLeftNoticeKey(
  reason: QueueLeftReason | undefined,
  requeued = false
):
  | 'matchmaking.adminRemoved'
  | 'matchmaking.offlineExpired'
  | 'matchmaking.offlineExpiredRequeued'
  | null {
  if (reason === 'ADMIN_REMOVED') return 'matchmaking.adminRemoved'
  if (reason === 'OFFLINE_EXPIRED')
    return requeued ? 'matchmaking.offlineExpiredRequeued' : 'matchmaking.offlineExpired'
  return null
}

/** Maps the server's while-queued error codes to the reason they report. */
export function queueLeftReasonForErrorCode(code: string): QueueLeftReason | null {
  if (code === 'ADMIN_QUEUE_REMOVED') return 'ADMIN_REMOVED'
  if (code === 'QUEUE_OFFLINE_EXPIRED') return 'OFFLINE_EXPIRED'
  return null
}
