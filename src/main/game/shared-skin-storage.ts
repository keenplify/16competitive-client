import { app } from 'electron'
import { usesWindowsXash, windowsXashRoot } from './windows-xash'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { getSavedCs16Executable } from './game-settings'
import { ensureLauncherContentDirectory } from './game-directory'
import { LegacyGameService } from './legacy-game-service'
import { prepareCs13MatchInstallation } from './cs13-match-installation'
import type { LegacyInstallation } from '../../shared/legacy-game'
import { ensureSharedModelDirectory, managedAssetDestination } from './shared-model-directory'

let pending: Promise<void> = Promise.resolve()
let sharedAssetUserData: string | null = null

/** Share verified model bytes with the desktop client, without sharing its login or settings. */
export function configureNativeHelperSharedAssets(desktopUserData: string): void {
  if (!process.argv.includes('--native-helper-runtime') || !isAbsolute(desktopUserData))
    throw new Error('Invalid helper asset storage')
  sharedAssetUserData = desktopUserData
}

export function sharedModelDirectory(): string {
  return join(
    sharedAssetUserData ?? app.getPath('userData'),
    'game-assets',
    'models',
    '16competitive'
  )
}

export async function prepareSkinStorage(
  game: 'cs16' | 'cs13' = 'cs16',
  forMatch = false
): Promise<{
  contentRoot: string
  destination: (path: string) => Promise<string>
}> {
  const shared = sharedModelDirectory()
  let contentRoot: string | null | undefined
  let legacy: LegacyInstallation | null = null
  if (game === 'cs13') {
    const profile = await new LegacyGameService({
      settingsPath: join(app.getPath('userData'), 'cs13-installation.json'),
      platform: process.platform,
      chooseFolder: async () => null,
      isBusy: () => false,
      launch: async () => {}
    }).get()
    if (!profile.ok) throw new Error('legacy.error.settingsFailed')
    legacy = profile.value.installation ?? null
    contentRoot = legacy?.gameDirectory
    if (!contentRoot)
      throw new Error(
        profile.value.folderPath
          ? 'legacy.error.invalidInstallation'
          : 'legacy.error.installationRequired'
      )
  } else if (usesWindowsXash()) {
    contentRoot = join(windowsXashRoot(), 'cstrike')
  } else {
    const executable = (await getSavedCs16Executable()) ?? process.env.CS16_CLIENT_EXECUTABLE_PATH
    contentRoot =
      executable && isAbsolute(executable)
        ? await ensureLauncherContentDirectory(
            process.env.CS16_CLIENT_GAME_DIRECTORY
              ? resolve(process.env.CS16_CLIENT_GAME_DIRECTORY)
              : dirname(executable)
          )
        : null
    if (!contentRoot)
      throw new Error('Choose your Counter-Strike folder in Settings before joining a match.')
  }
  // Catalog sync and match preparation may overlap; migrations must serialize.
  let matchRoot = contentRoot
  const task = pending
    .catch(() => undefined)
    .then(async () => {
      await ensureSharedModelDirectory(contentRoot, shared)
      // Matches run from the stock cstrike folder. A stock install downloads
      // into it directly; only a launcher-managed cstrk13 install gets one built.
      if (forMatch && legacy && legacy.modDirectory !== 'cstrike') {
        const matchInstall = await prepareCs13MatchInstallation(legacy, process.platform, 'cstrike')
        matchRoot = matchInstall.gameDirectory
        await ensureSharedModelDirectory(matchRoot, shared)
      }
    })
  pending = task
  await task
  return {
    contentRoot: matchRoot,
    destination: (path) =>
      path.startsWith('models/16competitive/')
        ? managedAssetDestination(shared, path.slice('models/16competitive/'.length))
        : managedAssetDestination(matchRoot, path)
  }
}
