import type {
  CustomGameMode,
  CustomHalfRounds,
  SelectableHalfRounds
} from '../../../../shared/custom-games'
import type { FormatNameKey, MatchmakingMap } from '../../../../shared/matchmaking'

/**
 * A room's mode as the picker shows it: team modes split into MR12 and race to 30,
 * and Legacy 1.3 also offers race to 5.
 */
export type RoomModeChoice =
  (CustomGameMode | 'winter_ffa' | Extract<FormatNameKey, `${string}_race30`>) | 'cs13_3v3_race5'
type TeamMode = 'unrated' | 'cs13_3v3'
const isTeamMode = (mode: string): mode is TeamMode => mode === 'unrated' || mode === 'cs13_3v3'
const winterMaps = new Set(['cs_office', 'aim_glacier', 'fy_iceworld2k', 'de_dust2_snow'])

export type FfaPool = 'winter_ffa' | 'ffa'
export function ffaPool(id: string): FfaPool {
  return winterMaps.has(id) ? 'winter_ffa' : 'ffa'
}

export function backendMode(choice: RoomModeChoice): CustomGameMode {
  if (choice === 'unrated_race30') return 'unrated'
  if (choice === 'cs13_3v3_race30' || choice === 'cs13_3v3_race5') return 'cs13_3v3'
  return choice === 'winter_ffa' ? 'ffa' : choice
}

export function roomHalfRounds(choice: RoomModeChoice): SelectableHalfRounds | undefined {
  if (choice === 'unrated_race30' || choice === 'cs13_3v3_race30') return 30
  if (choice === 'cs13_3v3_race5') return 5
  if (isTeamMode(choice)) return 15
  return undefined
}

export function roomModeChoice(
  mode: CustomGameMode,
  mapId: string,
  halfRounds?: CustomHalfRounds
): RoomModeChoice {
  // A room still reporting the retired MR12 value is the plain format.
  if (halfRounds === 30 && isTeamMode(mode)) return `${mode}_race30`
  if (halfRounds === 5 && mode === 'cs13_3v3') return 'cs13_3v3_race5'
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
    if (mode === 'cs13_3v3') return [mode, 'cs13_3v3_race30', 'cs13_3v3_race5']
    if (isTeamMode(mode)) return [mode, `${mode}_race30`]
    if (mode !== 'ffa' || !maps.length) return [mode]
    return (['winter_ffa', 'ffa'] as const).filter((choice) =>
      maps.some((map) => supportsChoice(map, choice))
    )
  })
}

/**
 * Choices a Legacy 1.3 room cannot use without a bet when the host's community
 * plays no-bet rooms as race to 5 (the server enforces the same rule).
 */
export function needsBet(choice: RoomModeChoice, noBetRaceToFive: boolean): boolean {
  return noBetRaceToFive && backendMode(choice) === 'cs13_3v3' && choice !== 'cs13_3v3_race5'
}

export function customModeLabel(choice: RoomModeChoice) {
  return choice === 'winter_ffa'
    ? 'warmup.tab'
    : (`customRoom.mode.${backendMode(choice)}` as const)
}
