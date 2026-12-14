import { app } from 'electron'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Cs13DisplayFix, cs13GameProcess } from './cs13-display-fix'
import { registerManagedAdapterShutdown } from './managed-session-registry'

let fix: Cs13DisplayFix | null = null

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
      workDirectory: join(app.getPath('userData'), 'menu-fix')
    })
    registerManagedAdapterShutdown(() => fix!.stop())
  }
  return fix
}
