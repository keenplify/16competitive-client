import type { GameSettings } from '../../shared/game-settings'

type FastSwitchSettings = Pick<GameSettings, 'fastSwitchManaged' | 'fastSwitchEnabled'>

/** One preference representation for the config and the native NextClient handoff. */
export function fastSwitchPreference(settings: FastSwitchSettings): '0' | '1' | 'inherit' {
  return settings.fastSwitchManaged ? (settings.fastSwitchEnabled ? '1' : '0') : 'inherit'
}

/**
 * The same preference as startup arguments, for games whose launcher passes cvars on the command
 * line (Counter-Strike 1.3). Nothing is passed while the player has not chosen, so the game keeps
 * its own value.
 */
export function fastSwitchLaunchArgs(settings: FastSwitchSettings): string[] {
  const value = fastSwitchPreference(settings)
  return value === 'inherit' ? [] : ['+hud_fastswitch', value]
}

export function fastSwitchCommands(settings: FastSwitchSettings): string[] {
  const value = fastSwitchPreference(settings)
  return value === 'inherit' ? [] : [`hud_fastswitch "${value}"`]
}
