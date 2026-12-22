/** Public MMR history: each player's rating at the start and end of a period. */

export const MMR_HISTORY_MAX_DAYS = 366
export const MMR_HISTORY_MAX_PLAYERS = 20
export const MMR_HISTORY_RECENT_DAYS = 30
const MAX_FILE_BYTES = 8 * 1024 * 1024
const MAX_ENTRIES = 5_000

/** Whole UTC days, both included, as YYYY-MM-DD. */
export interface MmrHistoryRange {
  from: string
  to: string
}

export interface MmrHistoryEntry {
  playerId: string
  username: string
  flagCountryCode: string | null
  startMmr: number
  endMmr: number
  change: number
  /** How many times the rating changed in the period. */
  changes: number
}

export interface MmrHistoryFile {
  fileName: string
  bytes: Uint8Array
}

export type MmrHistoryRangeProblem = 'invalid' | 'order' | 'length'

const PLAYER_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const DAY_MS = 86_400_000

/** Midnight UTC of a real calendar day, or NaN (February 30 is not a day). */
const dayTime = (day: unknown): number => {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return Number.NaN
  const time = Date.parse(`${day}T00:00:00.000Z`)
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== day ? Number.NaN : time
}

/** Why a period cannot be requested, or null when it can. */
export function mmrHistoryRangeProblem(range: unknown): MmrHistoryRangeProblem | null {
  if (typeof range !== 'object' || range === null) return 'invalid'
  const { from, to } = range as Record<string, unknown>
  const start = dayTime(from)
  const end = dayTime(to)
  if (Number.isNaN(start) || Number.isNaN(end)) return 'invalid'
  if (start > end) return 'order'
  return (end - start) / DAY_MS + 1 > MMR_HISTORY_MAX_DAYS ? 'length' : null
}

export const isMmrHistoryRange = (range: unknown): range is MmrHistoryRange =>
  mmrHistoryRangeProblem(range) === null

export const isMmrHistoryPlayerIds = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= MMR_HISTORY_MAX_PLAYERS &&
  value.every((id) => typeof id === 'string' && PLAYER_ID.test(id))

/** The last `days` UTC days ending today. */
export function recentMmrHistoryRange(
  now: number,
  days = MMR_HISTORY_RECENT_DAYS
): MmrHistoryRange {
  const day = (time: number): string => new Date(time).toISOString().slice(0, 10)
  return { from: day(now - (days - 1) * DAY_MS), to: day(now) }
}

const query = (range: MmrHistoryRange): string =>
  `from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`

export const mmrHistoryPath = (range: MmrHistoryRange, playerIds: string[]): string =>
  `/leaderboard/mmr-history?${query(range)}&playerIds=${playerIds.join(',')}`

export const mmrHistoryExportPath = (range: MmrHistoryRange): string =>
  `/leaderboard/mmr-history/export?${query(range)}`

const isRating = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value)

/** Validates the server's summary; anything malformed is an error, never shown. */
/** Anything but an explicit yes hides the controls. */
export const parseMmrHistoryAccess = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && (value as { allowed?: unknown }).allowed === true

export function parseMmrHistory(value: unknown): MmrHistoryEntry[] {
  const players =
    typeof value === 'object' && value !== null ? (value as { players?: unknown }).players : null
  if (!Array.isArray(players) || players.length > MAX_ENTRIES)
    throw new Error('Invalid MMR history')
  return players.map((row: unknown) => {
    const entry = (typeof row === 'object' && row !== null ? row : {}) as Record<string, unknown>
    if (
      typeof entry.playerId !== 'string' ||
      !PLAYER_ID.test(entry.playerId) ||
      typeof entry.username !== 'string' ||
      entry.username.length === 0 ||
      entry.username.length > 80 ||
      !(
        entry.flagCountryCode === null ||
        (typeof entry.flagCountryCode === 'string' && /^[A-Z]{2}$/.test(entry.flagCountryCode))
      ) ||
      !isRating(entry.startMmr) ||
      !isRating(entry.endMmr) ||
      !isRating(entry.change) ||
      !isRating(entry.changes) ||
      entry.changes < 1
    ) {
      throw new Error('Invalid MMR history entry')
    }
    return {
      playerId: entry.playerId,
      username: entry.username,
      flagCountryCode: entry.flagCountryCode,
      startMmr: entry.startMmr,
      endMmr: entry.endMmr,
      change: entry.change,
      changes: entry.changes
    }
  })
}

/** Names the download after its period and refuses anything that is not an .xlsx (a ZIP). */
export function mmrHistoryFile(range: MmrHistoryRange, bytes: Uint8Array): MmrHistoryFile {
  if (bytes.length < 4 || bytes.length > MAX_FILE_BYTES || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error('Invalid MMR history file')
  }
  return { fileName: `mmr-history-${range.from}-${range.to}.xlsx`, bytes }
}
