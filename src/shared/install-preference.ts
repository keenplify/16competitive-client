/** The game a download asked the launcher to set up first. It only orders onboarding. */
export type PreferredGame = 'cs13'

export const isPreferredGame = (value: unknown): value is PreferredGame => value === 'cs13'

/**
 * Downloads from the 1.3 Competitive page carry `--game-cs13` in their filename, before any
 * `--partner-<id>` suffix so partner attribution keeps working. Browsers may add ` (1)`.
 */
export const preferredGameFromDownloadName = (name: string): PreferredGame | null =>
  /--game-cs13(?![a-z0-9])/i.test(name) ? 'cs13' : null
