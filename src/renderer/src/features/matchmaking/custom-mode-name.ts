import { communityModeName } from '../../../../shared/matchmaking'
import { customModeLabel, roomHalfRounds, type RoomModeChoice } from './winter-ffa-label'

type ModeNameKey = ReturnType<typeof customModeLabel> | 'modeExplainer.raceTag'

/** A room mode's name: the community's own name when it set one, else the translation. */
export function customModeName(
  choice: RoomModeChoice,
  translate: (key: ModeNameKey, params?: { target: number }) => string,
  choices: readonly RoomModeChoice[] = []
): string {
  const name = choice === 'winter_ffa' ? undefined : communityModeName(choice)
  if (name && choices.some((other) => other !== choice && communityModeName(other) === name))
    return `${name} · ${translate(customModeLabel(choice))}`
  if (name) return name
  const half = roomHalfRounds(choice)
  const label = translate(customModeLabel(choice))
  if (half === 30) return `${label} · ${translate('modeExplainer.raceTag', { target: 30 })}`
  return half ? `${label} · MR${half}` : label
}
