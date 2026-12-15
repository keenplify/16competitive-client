import { chmod, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { getPartnerBranding } from '../partner-branding'

/**
 * Owner decision, December 15, 2026: a community may ask that players' config.cfg is
 * writable when they play, because its installer ships the file read-only and the game
 * then cannot save settings.
 *
 * This is the only code allowed near config.cfg. It clears the read-only attribute and
 * nothing else: the file is never opened, read, written, created, moved or deleted, and
 * a link is left alone.
 */
export async function clearConfigReadOnly(directory: string): Promise<boolean> {
  const file = join(directory, 'config.cfg')
  try {
    const stats = await lstat(file)
    if (!stats.isFile() || (stats.mode & 0o200) !== 0) return false
    await chmod(file, stats.mode | 0o200)
    return true
  } catch {
    // Without rights the attribute stays; an elevated retry passes through here again.
    return false
  }
}

/** Runs before every game start; never blocks or fails the launch. */
export async function unlockGameConfigIfRequested(directories: (string | null)[]): Promise<void> {
  try {
    if ((await getPartnerBranding()).branding?.unlockGameConfig !== true) return
  } catch {
    return
  }
  for (const directory of new Set(directories)) if (directory) await clearConfigReadOnly(directory)
}
