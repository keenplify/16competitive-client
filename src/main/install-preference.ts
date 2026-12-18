import { app } from 'electron'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import {
  isPreferredGame,
  preferredGameFromDownloadName,
  type PreferredGame
} from '../shared/install-preference'

const marker = (): string => join(app.getPath('userData'), 'install-preference.json')

const readMarker = async (path: string): Promise<PreferredGame | null> => {
  const bytes = await readFile(path).catch(() => null)
  if (!bytes || bytes.length > 1024) return null
  try {
    const value: unknown = JSON.parse(bytes.toString('utf8'))
    const game = value && typeof value === 'object' ? (value as { game?: unknown }).game : null
    return isPreferredGame(game) ? game : null
  } catch {
    return null
  }
}

/**
 * The Windows installer writes resources/install-preference.json from its own filename (see
 * build/partner-attribution.nsh); an AppImage keeps its download name. Updates replace the
 * resources folder, so the first answer is kept in user data.
 */
export const detectPreferredGame = async (): Promise<PreferredGame | null> => {
  const installed = app.isPackaged
    ? await readMarker(join(process.resourcesPath, 'install-preference.json'))
    : null
  const game =
    installed ?? preferredGameFromDownloadName(basename(process.env.APPIMAGE ?? process.execPath))
  if (!game) return readMarker(marker())
  try {
    await mkdir(app.getPath('userData'), { recursive: true })
    await writeFile(marker(), JSON.stringify({ game }), { mode: 0o600 })
  } catch (error) {
    console.warn(
      '[Install] could not keep the preferred game',
      (error as NodeJS.ErrnoException).code
    )
  }
  return game
}
