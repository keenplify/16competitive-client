import { API_BASE_URL } from './config'
import { getSessionToken } from './auth'
import { parseMatchStanding } from '../shared/leaderboard'
import {
  isMmrHistoryPlayerIds,
  isMmrHistoryRange,
  mmrHistoryExportPath,
  mmrHistoryFile,
  mmrHistoryPath,
  parseMmrHistory,
  parseMmrHistoryAccess
} from '../shared/mmr-history'
import type { MmrHistoryEntry, MmrHistoryFile } from '../shared/mmr-history'
import { matchmakingConnection } from './matchmaking'
import { resolvePreferredMatchmakingApiUrl } from './matchmaking-regions'

import type {
  FeaturedRankedLadder,
  LeaderboardEntry,
  RankedLadderEntry,
  TopMmrLeaderboard
} from '../shared/leaderboard'

export async function getMatchStanding(matchId: unknown) {
  if (typeof matchId !== 'string' || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(matchId)) {
    throw new Error('Invalid match ID')
  }
  const token = getSessionToken()
  if (!token) return null
  const origin =
    matchmakingConnection.getActiveApiUrl() ?? (await resolvePreferredMatchmakingApiUrl())
  const response = await fetch(`${origin}/leaderboard/featured-ladder/matches/${matchId}`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000)
  })
  if (!response.ok) throw new Error(`Standings request failed (${response.status})`)
  return parseMatchStanding(await response.json())
}
const playerApiOrigin = async (): Promise<string> =>
  matchmakingConnection.getActiveApiUrl() ?? (await resolvePreferredMatchmakingApiUrl())

const sessionHeaders = (): { authorization: string } => {
  const token = getSessionToken()
  if (!token) throw new Error('Sign in to see MMR history')
  return { authorization: `Bearer ${token}` }
}

export async function getMmrHistoryAccess(): Promise<boolean> {
  const token = getSessionToken()
  if (!token) return false
  const response = await fetch(`${await playerApiOrigin()}/leaderboard/mmr-history/access`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000)
  })
  if (!response.ok) throw new Error(`MMR history access request failed (${response.status})`)
  return parseMmrHistoryAccess(await response.json())
}

export async function getMmrHistory(
  range: unknown,
  playerIds: unknown
): Promise<MmrHistoryEntry[]> {
  if (!isMmrHistoryRange(range) || !isMmrHistoryPlayerIds(playerIds)) {
    throw new Error('Invalid MMR history request')
  }
  const response = await fetch(`${await playerApiOrigin()}${mmrHistoryPath(range, playerIds)}`, {
    headers: sessionHeaders(),
    signal: AbortSignal.timeout(10_000)
  })
  if (!response.ok) throw new Error(`MMR history request failed (${response.status})`)
  return parseMmrHistory(await response.json())
}

export async function downloadMmrHistory(range: unknown): Promise<MmrHistoryFile> {
  if (!isMmrHistoryRange(range)) throw new Error('Invalid MMR history request')
  const response = await fetch(`${await playerApiOrigin()}${mmrHistoryExportPath(range)}`, {
    headers: sessionHeaders(),
    signal: AbortSignal.timeout(60_000)
  })
  if (!response.ok) throw new Error(`MMR history download failed (${response.status})`)
  return mmrHistoryFile(range, new Uint8Array(await response.arrayBuffer()))
}

const isTimestamp = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value))

const isCountryCode = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z]{2}$/.test(value)

const isEntry = (value: unknown): value is LeaderboardEntry => {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as unknown as Record<string, unknown>
  return (
    typeof entry.rank === 'number' &&
    Number.isInteger(entry.rank) &&
    entry.rank > 0 &&
    typeof entry.playerId === 'string' &&
    /^[0-9a-f-]{36}$/i.test(entry.playerId) &&
    typeof entry.username === 'string' &&
    entry.username.length > 0 &&
    entry.username.length <= 80 &&
    (entry.flagCountryCode === null || isCountryCode(entry.flagCountryCode)) &&
    typeof entry.mmr === 'number' &&
    Number.isFinite(entry.mmr)
  )
}

const isTopMmrLeaderboard = (value: unknown): value is Omit<TopMmrLeaderboard, 'currentPlayer'> => {
  if (typeof value !== 'object' || value === null) return false
  const leaderboard = value as Record<string, unknown>
  return (
    isTimestamp(leaderboard.generatedAt) &&
    isTimestamp(leaderboard.refreshAt) &&
    Array.isArray(leaderboard.entries) &&
    leaderboard.entries.length <= 10 &&
    leaderboard.entries.every(isEntry)
  )
}

const getCurrentPlayerStanding = async (continentOf?: string): Promise<LeaderboardEntry | null> => {
  const token = getSessionToken()
  if (!token) return null

  const regionQuery = continentOf ? `?continentOf=${encodeURIComponent(continentOf)}` : ''
  const response = await fetch(`${API_BASE_URL}/leaderboard/me${regionQuery}`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)

  if (!response || response.status === 401 || response.status === 404) return null

  const body: unknown = await response.json().catch(() => null)
  if (!response.ok || !isEntry(body)) return null
  return body
}

export const getTopMmrLeaderboard = async (continentOf?: string): Promise<TopMmrLeaderboard> => {
  if (continentOf !== undefined && !isCountryCode(continentOf)) {
    throw new Error('Invalid leaderboard country')
  }

  const regionQuery = continentOf ? `?continentOf=${encodeURIComponent(continentOf)}` : ''
  const response = await fetch(`${API_BASE_URL}/leaderboard/top-mmr${regionQuery}`, {
    signal: AbortSignal.timeout(10_000)
  }).catch(() => {
    throw new Error('Could not reach the matchmaking server')
  })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    console.error('[Leaderboard] request failed', { status: response.status, continentOf })
    throw new Error('Could not load the leaderboard')
  }
  if (!isTopMmrLeaderboard(body)) {
    throw new Error('The matchmaking server returned an invalid leaderboard')
  }

  const currentPlayer = await getCurrentPlayerStanding(continentOf)
  return { ...body, currentPlayer }
}

const isRankedLadderEntry = (value: unknown): value is RankedLadderEntry => {
  if (!isEntry(value)) return false
  const entry = value as unknown as Record<string, unknown>
  return (
    typeof entry.gamesPlayed === 'number' &&
    Number.isInteger(entry.gamesPlayed) &&
    entry.gamesPlayed >= 0 &&
    (entry.lastPlayedAt === null || isTimestamp(entry.lastPlayedAt))
  )
}

const isFeaturedRankedLadder = (value: unknown): value is FeaturedRankedLadder => {
  if (typeof value !== 'object' || value === null) return false
  const body = value as Record<string, unknown>
  if (
    !isTimestamp(body.generatedAt) ||
    !isTimestamp(body.refreshAt) ||
    !Array.isArray(body.entries)
  ) {
    return false
  }
  if (!body.entries.every(isRankedLadderEntry)) return false
  if (body.ladder === null) return body.entries.length === 0
  if (typeof body.ladder !== 'object') return false
  const ladder = body.ladder as Record<string, unknown>
  return (
    typeof ladder.id === 'string' &&
    typeof ladder.slug === 'string' &&
    typeof ladder.title === 'string' &&
    (ladder.description === null || typeof ladder.description === 'string') &&
    (ladder.rewardText === null || typeof ladder.rewardText === 'string') &&
    isTimestamp(ladder.startsAt) &&
    isTimestamp(ladder.endsAt) &&
    typeof ladder.minimumGames === 'number' &&
    Number.isInteger(ladder.minimumGames) &&
    isTimestamp(ladder.publicFrom) &&
    isTimestamp(ladder.publicUntil)
  )
}

export const getFeaturedRankedLadder = async (): Promise<FeaturedRankedLadder> => {
  const response = await fetch(`${API_BASE_URL}/leaderboard/featured-ladder`, {
    signal: AbortSignal.timeout(10_000)
  }).catch(() => {
    throw new Error('Could not reach the matchmaking server')
  })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok || !isFeaturedRankedLadder(body)) {
    throw new Error('Could not load the ranked ladder')
  }
  return body
}
