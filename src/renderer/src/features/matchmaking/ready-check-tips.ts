import { isRankedMatchmakingMode, type MatchmakingMode } from '../../../../shared/matchmaking'
import type { CustomGameRoom } from '../../../../shared/custom-games'
import { readyCheckTips } from './tip-catalog'

// At Match Found we know the room rules but not the player's live server state.
// Leave commands with runtime checks to the server.
export function readyCheckTip(
  match: {
    matchId: string
    mode: MatchmakingMode
    isCustomRoom?: boolean
    dropIn?: boolean
    warmupPhase?: string
    teams: { teamA: readonly unknown[]; teamB: readonly unknown[] }
  },
  room: CustomGameRoom | null
) {
  const { matchId, mode } = match
  const custom = match.isCustomRoom || !!room
  const teamGame = mode !== 'ffa' && mode !== 'arena'
  const available = readyCheckTips.filter(({ scope }) => {
    switch (scope) {
      case 'notice':
        return true
      case 'pause':
        return custom
          ? !!room && teamGame && room.technicalTimeouts !== false
          : isRankedMatchmakingMode(mode)
      case 'break':
        return (
          !!room &&
          teamGame &&
          room.disableBreaks !== true &&
          match.teams.teamA.length > 1 &&
          match.teams.teamB.length > 1
        )
      case 'warmup':
        return !custom && match.dropIn && match.warmupPhase === 'WARMUP'
      case 'classic':
        // A Classic Mode room keeps it on for everyone, so the command does nothing there.
        return !mode.startsWith('cs13_') && room?.classicMode !== true
      case 'report':
      case 'whisper':
        return !mode.startsWith('cs13_')
      default:
        return false
    }
  })
  let seed = 0
  for (const char of matchId) seed = (seed * 31 + char.charCodeAt(0)) >>> 0
  return available[seed % available.length]
}
