import { loadGoldsrcLaunchArgs } from './goldsrc-cvars'
import { app, dialog, ipcMain, shell } from 'electron'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { CS13_DOWNLOAD_URL, LEGACY_GAME_CHANNELS } from '../../shared/legacy-game'
import { matchmakingConnection } from '../matchmaking'
import { resolveServiceApiUrl } from '../matchmaking-regions'
import { isCs13InstallOffered } from '../partner-branding'
import { cs13Adapter, LegacyInstallationError } from './adapters/cs13'
import { launchOrdinaryCounterStrike } from './cs16-launcher'
import { LegacyGameService } from './legacy-game-service'
import { installCs13 } from './cs13-managed-install'

export function registerLegacyGameIpc(): void {
  const service = new LegacyGameService({
    settingsPath: join(app.getPath('userData'), 'cs13-installation.json'),
    platform: process.platform,
    isBusy: () => matchmakingConnection.isBusyForDemo(),
    chooseFolder: async () => {
      // Technical version identifier only; renderer supplies the translated label.
      const result = await dialog.showOpenDialog({
        title: 'Counter-Strike 1.3',
        properties: ['openDirectory']
      })
      return result.canceled ? null : (result.filePaths[0] ?? null)
    },
    launch: (plan) =>
      launchOrdinaryCounterStrike(async () => {
        if (matchmakingConnection.isBusyForDemo()) throw new LegacyInstallationError('busy')
        // Revalidate after waiting for the shared launch/cleanup queue.
        const mod = plan.args.at(-1)
        if (mod !== 'cstrike' && mod !== 'cstrk13')
          throw new LegacyInstallationError('invalidInstallation')
        const installation = await cs13Adapter.validateInstallation(
          join(plan.cwd, mod),
          process.platform
        )
        const cvarArgs = await loadGoldsrcLaunchArgs()
        const fresh = cs13Adapter.buildMenuLaunchPlan(installation)
        if (matchmakingConnection.isBusyForDemo()) throw new LegacyInstallationError('busy')
        const child = spawn(fresh.executable, [...fresh.args, ...cvarArgs], {
          cwd: fresh.cwd,
          shell: false,
          detached: true,
          stdio: 'ignore',
          // Launch tickets and session variables must not cross into an ordinary game.
          env: Object.fromEntries(
            Object.entries(process.env).filter(
              ([key]) =>
                key !== 'LD_PRELOAD' &&
                !/^(?:PAPAMO_|SIXTEEN|CS16|COMPETITIVE|STEAM_APP|SteamApp|SteamGame)/.test(key)
            )
          )
        })
        await new Promise<void>((resolve, reject) => {
          child.once('spawn', resolve)
          child.once('error', reject)
        })
        child.unref()
        console.info('[LegacyGame] Ordinary Counter-Strike 1.3 menu launched', {
          runtime: installation.runtime,
          modDirectory: installation.modDirectory
        })
      })
  })
  ipcMain.handle(LEGACY_GAME_CHANNELS.get, () => service.get())
  ipcMain.handle(LEGACY_GAME_CHANNELS.choose, () => service.choose())
  ipcMain.handle(LEGACY_GAME_CHANNELS.install, () => service.choose(async () => {
    if (!(await isCs13InstallOffered())) throw new LegacyInstallationError('installUnavailable')
    const profile = await service.get()
    try {
      return await installCs13(join(app.getPath('userData'), 'games', 'cs13'),
        profile.ok ? profile.value.folderPath : null, async () => {
          const pick = await dialog.showOpenDialog({ title: 'Half-Life (WON)', properties: ['openDirectory'] })
          return pick.canceled ? null : pick.filePaths[0] ?? null
        }, process.platform, resolveServiceApiUrl)
    } catch (error) {
      if (error instanceof LegacyInstallationError) throw error
      console.warn('[CS13] Managed game installation failed', { code: (error as NodeJS.ErrnoException).code })
      throw new LegacyInstallationError('installFailed')
    }
  }))
  ipcMain.handle(LEGACY_GAME_CHANNELS.launch, () => service.launch())
  ipcMain.handle(LEGACY_GAME_CHANNELS.openDownload, async () => {
    try {
      await shell.openExternal(CS13_DOWNLOAD_URL)
      return { ok: true, value: null }
    } catch {
      return { ok: false, error: 'downloadFailed' }
    }
  })
}
