import { app } from 'electron'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import {
  Cs13DisplayFix,
  cs13GameProcess,
  dxwndWindow,
  parseCs13EngineMode,
  type DxwndWindow
} from './cs13-display-fix'
import { currentGameDisplayResolution } from './game-display'
import { registerManagedAdapterShutdown } from './managed-session-registry'

const execFileAsync = promisify(execFile)

let fix: Cs13DisplayFix | null = null

/** The game's own resolution, centred on the display the launcher is on. */
async function gameWindow(): Promise<DxwndWindow | null> {
  const { stdout } = await execFileAsync(
    'reg.exe',
    ['query', 'HKCU\\Software\\Valve\\Half-Life\\Settings'],
    { windowsHide: true, timeout: 5_000, maxBuffer: 64 * 1024 }
  ).catch(() => ({ stdout: '' }))
  return dxwndWindow(parseCs13EngineMode(stdout), currentGameDisplayResolution())
}

/**
 * Starts the Windows menu fix for this Counter-Strike 1.3 executable before the game is spawned.
 * Does nothing on other platforms. A failure is logged and the game starts without the fix.
 */
export function startCs13DisplayFix(executablePath: string): Promise<boolean> {
  return displayFix().start(cs13GameProcess(executablePath, existsSync))
}

/** Opens DxWnd's window on the profile for this executable so the player can change it. */
export function editCs13DisplayFix(executablePath: string): Promise<boolean> {
  return displayFix().edit(cs13GameProcess(executablePath, existsSync))
}

/** Discards the player's changes to the profile. */
export function resetCs13DisplayFix(): Promise<boolean> {
  return displayFix().reset()
}

function displayFix(): Cs13DisplayFix {
  if (!fix) {
    const bundled = process.resourcesPath ? join(process.resourcesPath, 'menu-fix') : ''
    fix = new Cs13DisplayFix({
      platform: process.platform,
      sourceDirectory:
        bundled && existsSync(join(bundled, 'dxwnd.exe')) ? bundled : resolve('resources/dxwnd'),
      workDirectory: join(app.getPath('userData'), 'menu-fix'),
      window: gameWindow
    })
    registerManagedAdapterShutdown(() => fix!.stop())
  }
  return fix
}
