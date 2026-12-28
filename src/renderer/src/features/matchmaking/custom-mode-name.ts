import { communityModeName } from '../../../../shared/matchmaking'
import { customModeLabel, roomHalfRounds, type RoomModeChoice } from './winter-ffa-label'

type ModeNameKey =
  ReturnType<typeof customModeLabel> | 'modeExplainer.raceTag' | 'customRoom.betNoBet'

/**
 * The community's own name for a room choice. A plain Casual or Legacy 1.3 room
 * uses its room name when the community set one, else the queue's name.
 */
function communityRoomName(choice: RoomModeChoice): string | undefined {
  // Race to 5 has no community name of its own.
  if (choice === 'winter_ffa' || choice === 'cs13_3v3_race5') return undefined
  const roomName =
    choice === 'unrated' || choice === 'cs13_3v3' ? communityModeName(`${choice}_room`) : undefined
  return roomName ?? communityModeName(choice)
}

/**
 * A room mode's name: the community's own name when it set one, else the translation.
 * `raceToFiveIsNoBet` is the host community's rule that race to 5 is the no-bet
 * format; there it reads "CS13 · Race to 5 (No bet)".
 */
export function customModeName(
  choice: RoomModeChoice,
  translate: (key: ModeNameKey, params?: { target: number }) => string,
  choices: readonly RoomModeChoice[] = [],
  raceToFiveIsNoBet = false
): string {
  const name = communityRoomName(choice)
  if (name && choices.some((other) => other !== choice && communityRoomName(other) === name))
    return `${name} · ${translate(customModeLabel(choice))}`
  if (name) return name
  const half = roomHalfRounds(choice)
  const label = translate(customModeLabel(choice))
  if (half === 30 || half === 5) {
    const race = `${label} · ${translate('modeExplainer.raceTag', { target: half })}`
    return half === 5 && raceToFiveIsNoBet ? `${race} (${translate('customRoom.betNoBet')})` : race
  }
  if (choice === '2v2') return `${label} · MR8`
  // A plain room plays MR12 like the queue; 15 is only the format's stored value.
  return half ? `${label} · MR12` : label
}
