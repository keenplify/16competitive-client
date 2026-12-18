import type { MatchmakingMode } from './matchmaking'

/** A match of two halves: first to `roundsToWin`, `halfRounds` counts wins for a race and rounds for MR. */
export interface RoundFormat {
  kind: 'halves'
  halfRounds: number
  roundsToWin: number
  /** Rounds per side in each overtime block; 0 means one deciding round instead. */
  overtimeHalfRounds: number
  /** Arena: nothing is bought, guns are picked up on the map. */
  pickupsOnly: boolean
  /**
   * Race to 30: teams swap once when either team reaches `halfRounds` wins and play on until a team has `roundsToWin`. No tie, no overtime.
   */
  race: boolean
}

/** Free-for-all: no teams or rounds, first player to `target` points. */
export interface FfaFormat {
  kind: 'ffa'
  target: number
  /** Winter FFA pays a bonus point for stopping the leader's streak. */
  leaderBounty: boolean
}

export type ModeFormat = RoundFormat | FfaFormat

/** Mirrors the backend's rounds-to-win table. */
const ROUNDS_TO_WIN: Partial<Record<MatchmakingMode, number>> = {
  '3v3': 16,
  '5v5': 16,
  unrated: 16,
  legacy: 9,
  legacy_3v3: 9,
  cs13_3v3: 16,
  cs13_1v1: 16,
  arena: 9
}
const FFA_TARGET = 50
const WINTER_FFA_TARGET = 30

/** Custom team rooms may choose race to 30 (12 is the retired MR12); `winter` marks a Winter FFA map. */
export function modeFormat(
  mode: MatchmakingMode,
  options: { halfRounds?: 12 | 15 | 30; winter?: boolean } = {}
): ModeFormat | null {
  if (mode === 'ffa')
    return options.winter
      ? { kind: 'ffa', target: WINTER_FFA_TARGET, leaderBounty: true }
      : { kind: 'ffa', target: FFA_TARGET, leaderBounty: false }
  const arena = mode === 'arena'
  if (options.halfRounds === 30 && !arena && ROUNDS_TO_WIN[mode])
    return {
      kind: 'halves',
      halfRounds: 15,
      roundsToWin: 30,
      overtimeHalfRounds: 0,
      pickupsOnly: false,
      race: true
    }
  const roundsToWin =
    options.halfRounds && !arena && ROUNDS_TO_WIN[mode]
      ? options.halfRounds + 1
      : ROUNDS_TO_WIN[mode]
  return roundsToWin
    ? {
        kind: 'halves',
        halfRounds: roundsToWin - 1,
        roundsToWin,
        overtimeHalfRounds: arena ? 0 : 3,
        pickupsOnly: arena,
        race: false
      }
    : null
}
