import { join } from 'node:path'
import { stat } from 'node:fs/promises'
import { macGameDataRoot } from './mac-xash'
import type { GameSettings } from '../../shared/game-settings'

// Local opt-in. The normal Windows helper owns all other Windows launches.
export function usesWindowsXash(): boolean {
  return (
    process.platform === 'win32' &&
    process.arch === 'x64' &&
    process.env.SIXTEEN_WINDOWS_XASH === '1'
  )
}

export function windowsXashRoot(): string {
  if (!usesWindowsXash() || !process.env.LOCALAPPDATA)
    throw new Error('Windows Xash is unavailable')
  return join(process.env.LOCALAPPDATA, '16competitive', 'games', 'xash3d-win64', 'runtime')
}

export async function windowsXashSettings(settings: GameSettings): Promise<GameSettings> {
  const cs16ExecutablePath = join(windowsXashRoot(), 'xash3d.exe')
  if (!(await stat(cs16ExecutablePath)).isFile()) throw new Error('Windows Xash engine is missing')
  const cs16FolderPath = await macGameDataRoot(
    process.env.SIXTEEN_XASH_DATA_ROOT ?? settings.cs16FolderPath
  )
  return { ...settings, cs16ExecutablePath, cs16FolderPath }
}
