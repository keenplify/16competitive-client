import type { CustomGameMode } from '../../../../shared/custom-games'
import type { MatchmakingMap } from '../../../../shared/matchmaking'

export type RoomModeChoice = CustomGameMode | 'winter_ffa' | 'unrated_mr12' | 'cs13_3v3_mr12'
const winterMaps = new Set(['cs_office', 'aim_glacier', 'fy_iceworld2k', 'de_dust2_snow'])

export type FfaPool = 'winter_ffa' | 'ffa'
export function ffaPool(id: string): FfaPool {
  return winterMaps.has(id) ? 'winter_ffa' : 'ffa'
}

export function backendMode(choice: RoomModeChoice): CustomGameMode {
  if (choice === 'unrated_mr12') return 'unrated'
  if (choice === 'cs13_3v3_mr12') return 'cs13_3v3'
  return choice === 'winter_ffa' ? 'ffa' : choice
}

export function roomHalfRounds(choice: RoomModeChoice): 12 | 15 | undefined {
  if (choice === 'unrated_mr12' || choice === 'cs13_3v3_mr12') return 12
  if (choice === 'unrated' || choice === 'cs13_3v3') return 15
  return undefined
}

export function roomModeChoice(
  mode: CustomGameMode,
  mapId: string,
  halfRounds?: 12 | 15
): RoomModeChoice {
  if (halfRounds === 12 && (mode === 'unrated' || mode === 'cs13_3v3')) return `${mode}_mr12`
  return mode === 'ffa' ? ffaPool(mapId) : mode
}

export function supportsChoice(map: MatchmakingMap, choice: RoomModeChoice): boolean {
  const mode = backendMode(choice)
  return (
    map.customModes.includes(mode) &&
    roomModeChoice(mode, map.id, roomHalfRounds(choice)) === choice
  )
}

export function roomModeChoices(modes: CustomGameMode[], maps: MatchmakingMap[]): RoomModeChoice[] {
  return modes.flatMap((mode): RoomModeChoice[] => {
    if (mode === 'unrated' || mode === 'cs13_3v3') return [mode, `${mode}_mr12`]
    if (mode !== 'ffa' || !maps.length) return [mode]
    return (['winter_ffa', 'ffa'] as const).filter((choice) =>
      maps.some((map) => supportsChoice(map, choice))
    )
  })
}

export function customModeLabel(choice: RoomModeChoice) {
  return choice === 'winter_ffa'
    ? 'warmup.tab'
    : (`customRoom.mode.${backendMode(choice)}` as const)
}
