import { app } from 'electron'
import { join } from 'node:path'
import { cs13Adapter } from './adapters/cs13'
import { startCs13DisplayFix } from './cs13-display-fix-runtime'
import { LegacyGameService } from './legacy-game-service'
import type { LegacyInstallation } from '../../shared/legacy-game'

async function savedInstallation(): Promise<LegacyInstallation> {
  const profile = await new LegacyGameService({
    settingsPath: join(app.getPath('userData'), 'cs13-installation.json'),
    platform: process.platform,
    chooseFolder: async () => null,
    isBusy: () => false,
    launch: async () => {}
  }).get()
  if (!profile.ok || !profile.value.installation) throw new Error('MATCH_DEMO_CS13_INSTALLATION')
  return profile.value.installation
}

export async function resolveLegacyDemo(): Promise<{
  executable: string
  argumentPrefix: string[]
  command: '+playdemo'
  gameDirectory: string
  cwd: string
  legacyExecutable: string
  env: NodeJS.ProcessEnv
}> {
  const installation = await savedInstallation()
  const plan = cs13Adapter.buildMenuLaunchPlan(installation)
  return {
    executable: plan.executable,
    argumentPrefix: plan.args,
    command: '+playdemo',
    gameDirectory: installation.gameDirectory,
    cwd: plan.cwd,
    legacyExecutable: installation.executablePath,
    env: Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) =>
          key !== 'LD_PRELOAD' &&
          !/^(?:PAPAMO_|SIXTEEN|CS16|COMPETITIVE|STEAM_APP|SteamApp|SteamGame)/.test(key)
      )
    )
  }
}

/** The saved CS 1.3 game: its folder and mod directory, for reading its own files. */
export const legacyGameFolders = async (): Promise<{ root: string; mod: string } | null> =>
  savedInstallation().then(
    (installation) => ({ root: installation.folderPath, mod: installation.modDirectory }),
    () => null
  )

export async function prepareLegacyDemo(executable: string, directory: string): Promise<void> {
  const current = await savedInstallation()
  if (current.executablePath !== executable || current.gameDirectory !== directory)
    throw new Error('MATCH_DEMO_CS13_INSTALLATION')
  if (process.platform === 'win32') await startCs13DisplayFix(executable)
}
