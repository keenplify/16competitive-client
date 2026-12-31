import type {
  CustomGameMode,
  CustomHalfRounds,
  SelectableHalfRounds
} from '../../../../shared/custom-games'
import type { FormatNameKey, MatchmakingMap } from '../../../../shared/matchmaking'

/**
 * A room's mode as the picker shows it. Legacy 1.3 splits into MR12, race to 30 and
 * race to 5. CS 1.6 rooms are MR12 only; `unrated_race30` remains so a room made
 * before that rule still shows its format.
 */
export type RoomModeChoice =
  (CustomGameMode | 'winter_ffa' | Extract<FormatNameKey, `${string}_race30`>) | 'cs13_3v3_race5'
type TeamMode = 'unrated' | 'cs13_3v3'
const isTeamMode = (mode: string): mode is TeamMode => mode === 'unrated' || mode === 'cs13_3v3'
const winterMaps = new Set(['cs_office', 'aim_glacier', 'fy_iceworld2k', 'de_dust2_snow'])

/**
 * A team's header colour: the side it starts on. Team 1 starts as Terrorists, unless a
 * knife round decides it. Backends that do not send `knifeRound` gave CS 1.6 rooms a
 * random first side, so those keep the old colours.
 */
export function startingSideTone(
  room: { mode: CustomGameMode; knifeRound?: boolean },
  team: 1 | 2
): 'blue' | 'red' | 'neutral' {
  if (room.knifeRound === undefined && room.mode !== 'cs13_3v3') return team === 1 ? 'blue' : 'red'
  if (room.knifeRound && room.mode !== 'arena') return 'neutral'
  return team === 1 ? 'red' : 'blue'
}

export type FfaPool = 'winter_ffa' | 'ffa'
export function ffaPool(id: string): FfaPool {
  return winterMaps.has(id) ? 'winter_ffa' : 'ffa'
}

export function backendMode(choice: RoomModeChoice): CustomGameMode {
  if (choice === 'unrated_race30') return 'unrated'
  if (choice === 'cs13_3v3_race30' || choice === 'cs13_3v3_race5') return 'cs13_3v3'
  return choice === 'winter_ffa' ? 'ffa' : choice
}

/** Classic Mode exists only in CS 1.6 rooms; Winter FFA has its own models and no /classic. */
export function supportsClassicMode(choice: RoomModeChoice): boolean {
  const mode = backendMode(choice)
  return mode !== 'cs13_3v3' && mode !== 'cs13_1v1' && choice !== 'winter_ffa'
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
    // Race to 30 and race to 5 are for Legacy 1.3 rooms only (owner decision 2026-12-21).
    if (mode === 'cs13_3v3') return [mode, 'cs13_3v3_race30', 'cs13_3v3_race5']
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

/**
 * The choice a Legacy 1.3 room shows and saves where the host's community makes
 * race to 5 the no-bet format: no bet means race to 5, and a bet moves a race
 * to 5 room to race to 30. Elsewhere the owner's choice stands.
 */
export function betRuleChoice(
  choice: RoomModeChoice,
  raceToFiveIsNoBet: boolean,
  hasBet: boolean
): RoomModeChoice {
  if (!raceToFiveIsNoBet || backendMode(choice) !== 'cs13_3v3') return choice
  if (!hasBet) return 'cs13_3v3_race5'
  return choice === 'cs13_3v3_race5' ? 'cs13_3v3_race30' : choice
}

/**
 * The owner picked a format that needs a bet and has not chosen one yet. The
 * room keeps showing that format, and cannot be saved, until a bet is chosen;
 * "No bet" goes back to race to 5.
 */
export function waitsForBet(
  choice: RoomModeChoice,
  raceToFiveIsNoBet: boolean,
  hasBet: boolean,
  picked: boolean
): boolean {
  return picked && !hasBet && needsBet(choice, raceToFiveIsNoBet)
}

export function customModeLabel(choice: RoomModeChoice) {
  return choice === 'winter_ffa'
    ? 'warmup.tab'
    : (`customRoom.mode.${backendMode(choice)}` as const)
}
