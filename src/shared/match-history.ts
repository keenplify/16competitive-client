import type { SkinPreviewRotation } from './skin-preview-rotation'
export const MATCH_HISTORY_CHANNELS = {
  watchDemo: 'match-history:watch-demo',
  get: 'match-history:get',
  getSummary: 'match-history:get-summary',
  getPlayerProfile: 'match-history:get-player-profile',
  getSurvey: 'match-history:get-survey',
  getPendingSurvey: 'match-history:get-pending-survey',
  submitSurvey: 'match-history:submit-survey'
} as const

export function hasMatchDemo(expiresAt?: string | null): boolean {
  return typeof expiresAt === 'string' && Date.parse(expiresAt) > Date.now()
}

export interface MatchHistoryEntry {
  demoExpiresAt?: string | null
  id: string
  mapId: string
  mode: string
  winner: string
  score: string
  completedAt: string
  team: string
  result: 'win' | 'loss'
  kills: number
  deaths: number
  assists: number
  headshots: number
  damage: number
  headshotPercent: number
  adr: number
  mmrBefore: number | null
  mmrAfter: number | null
  mmrChange: number | null
}

export interface MatchSummaryPlayer {
  id: string
  username: string
  team: string
  result: 'win' | 'loss'
  kills: number
  deaths: number
  assists: number
  headshots: number
  damage: number
  headshotPercent: number
  adr: number
  mmrBefore: number | null
  mmrAfter: number | null
  mmrChange: number | null
}

export interface MatchSummary {
  demoExpiresAt?: string | null
  id: string
  mapId: string
  mode: string
  winner: string
  score: string
  completedAt: string
  players: MatchSummaryPlayer[]
}

export interface MatchSurvey {
  comment?: string | null
  funRating: number
  fairnessRating: number
  createdAt: string
  updatedAt: string
}

export interface MatchSurveyStatus {
  eligible: boolean
  survey: MatchSurvey | null
}

export interface PendingMatchSurvey {
  matchId: string
  mapId: string
  mapDisplayName: string
  mode: string
  completedAt: string | null
}

export interface MatchSurveySubmission {
  survey: MatchSurvey
  pointsAwarded: number
}

export interface ProfileLoadoutSkin {
  previewHiddenTextures?: string[]
  previewRotation?: SkinPreviewRotation
  equipped?: boolean
  id: string
  name: string
  weaponKey: string
  gameVersion: string
}

export interface ProfileActivitySnapshot {
  total: number
  refreshedAt: string
  maps: Array<{ id: string; matches: number; wins: number }>
  modes: Array<{ id: string; matches: number; wins: number }>
}

export interface PartnerLevelProfile {
  partnerId: string
  communityName: string | null
  sourceName: string
  level: number
  xp: number
  rank: string
  prestige: number
  playtimeMinutes: number
  kills: number
  deaths: number
  importedAt: string
}

export interface PlayerProfile {
  customStats?: {
    categories: Array<{
      serverId: string
      communityName: string | null
      key: string
      name: string
      mix: boolean
      stats: Array<{ key: string; label: string; value: number }>
    }>
    merged: { kills: number; deaths: number; assists: number; wins: number; losses: number }
  }
  activity?: ProfileActivitySnapshot
  partnerStats?: { sessions: number; kills: number; deaths: number; seconds: number }
  partnerLevels?: PartnerLevelProfile[]
  recentMatches?: MatchHistoryEntry[]
  loadout?: ProfileLoadoutSkin[]
  level?: number
  levelTitle?: string
  id: string
  username: string
  mmr: number
  flagCountryCode: string | null
  wins: number
  losses: number
  kills: number
  deaths: number
  assists: number
  createdAt: string
}

export interface MatchHistoryApi {
  watchDemo?(matchId: string): Promise<void>
  get(): Promise<MatchHistoryEntry[]>
  getSummary(matchId: string): Promise<MatchSummary>
  getPlayerProfile(playerId: string): Promise<PlayerProfile>
  getSurvey(matchId: string): Promise<MatchSurveyStatus>
  getPendingSurvey(): Promise<PendingMatchSurvey | null>
  submitSurvey(
    matchId: string,
    funRating: number,
    fairnessRating: number,
    comment?: string
  ): Promise<MatchSurveySubmission>
}
