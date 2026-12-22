import type { MmrHistoryEntry, MmrHistoryFile, MmrHistoryRange } from './mmr-history'

export const LEADERBOARD_CHANNELS = {
  getMmrHistory: 'leaderboard:get-mmr-history',
  getMmrHistoryAccess: 'leaderboard:get-mmr-history-access',
  downloadMmrHistory: 'leaderboard:download-mmr-history',
  getMatchStanding: 'leaderboard:get-match-standing',
  getTopMmr: 'leaderboard:get-top-mmr',
  getFeaturedLadder: 'leaderboard:get-featured-ladder'
} as const

export interface LeaderboardEntry {
  rank: number
  playerId: string
  username: string
  flagCountryCode: string | null
  mmr: number
}

export interface TopMmrLeaderboard {
  generatedAt: string
  refreshAt: string
  entries: LeaderboardEntry[]
  currentPlayer: LeaderboardEntry | null
}

export interface RankedLadderEntry extends LeaderboardEntry {
  gamesPlayed: number
  lastPlayedAt: string | null
}

export interface PublicRankedLadder {
  id: string
  slug: string
  title: string
  description: string | null
  rewardText: string | null
  startsAt: string
  endsAt: string
  minimumGames: number
  publicFrom: string
  publicUntil: string
}

export interface FeaturedRankedLadder {
  generatedAt: string
  refreshAt: string
  ladder: PublicRankedLadder | null
  entries: RankedLadderEntry[]
}

export interface LeaderboardApi {
  getMatchStanding(matchId: string): Promise<MatchStanding | null>
  getTopMmr(continentOf?: string): Promise<TopMmrLeaderboard>
  getFeaturedLadder(): Promise<FeaturedRankedLadder>
  /** Rating at each end of the period for the listed players; unchanged players are absent. */
  /** Whether this account may see MMR history: skin creators, partners and staff. */
  getMmrHistoryAccess(): Promise<boolean>
  getMmrHistory(range: MmrHistoryRange, playerIds: string[]): Promise<MmrHistoryEntry[]>
  /** Excel workbook with one row per player for the period. */
  downloadMmrHistory(range: MmrHistoryRange): Promise<MmrHistoryFile>
}

export interface MatchStanding {
  title: string
  description: string | null
  rewardText: string | null
  endsAt: string | null
  entries: { playerId: string; username: string; rank: number; previousRank: number | null }[]
}

export function parseMatchStanding(value: unknown): MatchStanding | null {
  if (!value || typeof value !== 'object' || !('standing' in value))
    throw new Error('Invalid standings')
  const data = value.standing
  if (data === null) return null
  const validRank = (rank: unknown): rank is number =>
    typeof rank === 'number' && Number.isSafeInteger(rank) && rank > 0
  if (
    !data ||
    typeof data !== 'object' ||
    !('title' in data) ||
    typeof data.title !== 'string' ||
    !('entries' in data) ||
    !Array.isArray(data.entries) ||
    data.entries.length > 21
  ) {
    throw new Error('Invalid standings')
  }
  const entries = data.entries.map((row: unknown) => {
    if (
      !row ||
      typeof row !== 'object' ||
      !('playerId' in row) ||
      typeof row.playerId !== 'string' ||
      !('username' in row) ||
      typeof row.username !== 'string' ||
      !('rank' in row) ||
      !validRank(row.rank) ||
      !('previousRank' in row) ||
      !(row.previousRank === null || validRank(row.previousRank))
    ) {
      throw new Error('Invalid standing')
    }
    return {
      playerId: row.playerId,
      username: row.username,
      rank: row.rank,
      previousRank: row.previousRank
    }
  })
  return {
    title: data.title,
    entries,
    description: 'description' in data && typeof data.description === 'string' ? data.description : null,
    rewardText: 'rewardText' in data && typeof data.rewardText === 'string' ? data.rewardText : null,
    endsAt: 'endsAt' in data && typeof data.endsAt === 'string' && Number.isFinite(Date.parse(data.endsAt)) ? data.endsAt : null
  }
}
