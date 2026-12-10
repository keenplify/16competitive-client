import { communityModeName } from '../../../../shared/matchmaking'
import { customModeLabel, type RoomModeChoice } from './winter-ffa-label'
/** A room mode's name: the community's own name when it set one, else the translation. */
export function customModeName(
  choice: RoomModeChoice,
  translate: (key: ReturnType<typeof customModeLabel>) => string
): string {
  return (
    (choice === 'winter_ffa' ? undefined : communityModeName(choice)) ??
    translate(customModeLabel(choice))
  )
}
