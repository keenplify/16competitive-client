import { app, BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import { type AppUpdateStatus, UPDATE_CHANNELS } from '../shared/updater'
import {
  effectiveClientVersion,
  stageRendererUpdate,
  supportsRendererUpdates
} from './renderer-updates'
import { newerVersion } from '../shared/renderer-update'
import { recordInstallerAttempt, unfinishedInstallerVersion } from './update-recovery'

let status: AppUpdateStatus = { state: 'idle' }
let installStarted = false
let forcedExitTimer: ReturnType<typeof setTimeout> | null = null
let requiredUpdateVersion: string | null = null
let updaterInitialized = false
let lastSuccessfulUpdateCheck = 0
let updateCheckInFlight: Promise<void> | null = null
let postGameCheckPending = false
let rendererUpdateStaged = false
let showRecoveryOnce = false
const statusListeners = new Set<(status: AppUpdateStatus) => void>()

/** Main-process presentation observes the same state as the renderer fallback. */
export function onAppUpdateStatus(listener: (status: AppUpdateStatus) => void): () => void {
  statusListeners.add(listener)
  return () => {
    statusListeners.delete(listener)
  }
}

const INSTALL_QUIT_TIMEOUT_MS = 30_000
const MATCHMAKING_UPDATE_CHECK_TIMEOUT_MS = 7_500
const UPDATE_CHECK_FRESH_MS = 5 * 60_000
const UPDATE_CHECK_GRACE_MS = 24 * 60 * 60_000

function setStatus(nextStatus: AppUpdateStatus): void {
  status = nextStatus
  for (const listener of statusListeners) listener(status)
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(UPDATE_CHANNELS.status, status)
  }
}

function supportsSelfUpdate(): boolean {
  if (!app.isPackaged) return false
  // electron-updater supports Linux self-updates only for AppImage packages.
  return process.platform !== 'linux' || Boolean(process.env.APPIMAGE)
}

function requiredUpdateError(): Error {
  const version =
    requiredUpdateVersion ??
    (status.state === 'available' || status.state === 'downloading' || status.state === 'downloaded'
      ? status.version
      : null)
  return new Error(
    version
      ? `Launcher update v${version} is required before matchmaking. Please let the update finish and restart the client.`
      : 'A launcher update is required before matchmaking. Please let the update finish and restart the client.'
  )
}

function hasPendingUpdate(): boolean {
  const currentStatus = status
  return (
    requiredUpdateVersion !== null ||
    currentStatus.state === 'available' ||
    currentStatus.state === 'downloading' ||
    currentStatus.state === 'downloaded'
  )
}

function markUpdateFailure(message: string): void {
  if (forcedExitTimer) clearTimeout(forcedExitTimer)
  forcedExitTimer = null
  installStarted = false
  setStatus({
    state: 'error',
    message,
    ...(requiredUpdateVersion ? { requiredVersion: requiredUpdateVersion } : {})
  })
}

function initializeUpdater(): void {
  if (updaterInitialized || !supportsSelfUpdate()) return
  updaterInitialized = true
  const unfinished = unfinishedInstallerVersion()
  if (unfinished) {
    requiredUpdateVersion = unfinished
    showRecoveryOnce = true
    setStatus({
      state: 'error',
      failure: 'install',
      requiredVersion: unfinished,
      message: 'The previous update did not finish installing.'
    })
  }

  app.once('will-quit', () => {
    if (forcedExitTimer) clearTimeout(forcedExitTimer)
    forcedExitTimer = null
  })

  // electron-updater handles AppImage downloads and replaces the executable
  // after the current process exits. Do not use Gear Lever, which cannot copy
  // over an AppImage while it is running (Text file busy).
  autoUpdater.autoDownload = !supportsRendererUpdates()
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.on('checking-for-update', () => setStatus({ state: 'checking' }))
  autoUpdater.on('update-available', (info) => {
    if (supportsRendererUpdates() && !newerVersion(info.version, effectiveClientVersion())) {
      requiredUpdateVersion = null
      lastSuccessfulUpdateCheck = Date.now()
      setStatus({ state: 'idle' })
      return
    }
    lastSuccessfulUpdateCheck = 0
    requiredUpdateVersion = info.version
    setStatus({ state: 'available', version: info.version })
  })
  autoUpdater.on('update-not-available', () => {
    lastSuccessfulUpdateCheck = Date.now()
    requiredUpdateVersion = null
    setStatus({ state: 'idle' })
  })
  autoUpdater.on('download-progress', (progress) => {
    setStatus({
      state: 'downloading',
      version:
        status.state === 'available' || status.state === 'downloading'
          ? status.version
          : (requiredUpdateVersion ?? ''),
      percent: Math.round(progress.percent),
      downloadedBytes: progress.transferred,
      totalBytes: progress.total > 0 ? progress.total : null,
      bytesPerSecond: progress.bytesPerSecond
    })
  })
  autoUpdater.on('update-downloaded', (info) => {
    requiredUpdateVersion = info.version
    setStatus({ state: 'downloaded', version: info.version })
    forceRestartAndInstall()
  })
  autoUpdater.on('error', (error) => {
    console.warn('Automatic update failed:', error.message)
    markUpdateFailure(
      requiredUpdateVersion
        ? 'The required launcher update could not be installed automatically.'
        : 'Could not check for launcher updates.'
    )
  })
}

async function runUpdateCheck(): Promise<void> {
  if (!supportsSelfUpdate()) return
  initializeUpdater()
  if (updateCheckInFlight) return updateCheckInFlight

  const check = autoUpdater
    .checkForUpdates()
    .then(async (result) => {
      if (
        supportsRendererUpdates() &&
        requiredUpdateVersion &&
        result?.updateInfo.version === requiredUpdateVersion
      ) {
        const version = requiredUpdateVersion
        rendererUpdateStaged = await stageRendererUpdate(version, (progress) =>
          setStatus({ state: 'downloading', version, ...progress })
        )
        if (rendererUpdateStaged) {
          setStatus({ state: 'downloaded', version })
          forceRestartAndInstall()
        } else await autoUpdater.downloadUpdate()
      }
      // electron-updater normally emits update-not-available first, but keep
      // the state deterministic if a provider resolves without an event.
      if (status.state === 'checking') setStatus({ state: 'idle' })
    })
    .catch((error: unknown) => {
      if (status.state !== 'error') {
        console.warn(
          'Automatic update check failed:',
          error instanceof Error ? error.message : String(error)
        )
        markUpdateFailure('Could not download or check for launcher updates.')
      }
      throw error
    })
    .finally(() => {
      if (updateCheckInFlight === check) updateCheckInFlight = null
    })

  updateCheckInFlight = check
  return check
}

export function getAppUpdateStatus(): AppUpdateStatus {
  return status
}

export function restartAndInstallUpdate(): void {
  if (status.state !== 'downloaded') throw new Error('No downloaded update is available.')
  if (installStarted) return

  installStarted = true
  if (rendererUpdateStaged) {
    // Relaunch the existing executable. Its normal before-quit handler awaits
    // managed game recovery; never force-exit in the middle of DLL cleanup.
    app.relaunch()
    app.quit()
    return
  }
  // Never interrupt managed DLL recovery with a forced exit. Surface a stalled
  // shutdown while leaving recovery journals available for the next start.
  forcedExitTimer = setTimeout(
    () => markUpdateFailure('The launcher could not close to finish the update.'),
    INSTALL_QUIT_TIMEOUT_MS
  )

  try {
    recordInstallerAttempt(status.version)
    autoUpdater.quitAndInstall()
  } catch (error) {
    console.warn('[Updater] Could not start installer:', error)
    markUpdateFailure('Could not start the launcher update installer.')
  }
}

function forceRestartAndInstall(): void {
  // Give the renderer a moment to display the blocking restart state before
  // handing control to the platform updater.
  setTimeout(() => {
    if (status.state === 'downloaded') restartAndInstallUpdate()
  }, 500)
}

const LATEST_RELEASE_FEED =
  'https://github.com/keenplify/16competitive-client/releases/latest/download/latest.yml'
const NEWER_RELEASE_FRESH_MS = 5 * 60_000
let newerRelease: { at: number; version: string | null } | null = null

/**
 * Reads the version of the latest public release without starting a download, so the
 * launcher can tell a player it is outdated while they stay in control of when to update.
 */
export async function newerReleaseVersion(): Promise<string | null> {
  if (!supportsSelfUpdate()) return null
  if (newerRelease && Date.now() - newerRelease.at < NEWER_RELEASE_FRESH_MS)
    return newerRelease.version
  try {
    const response = await fetch(LATEST_RELEASE_FEED, { signal: AbortSignal.timeout(10_000) })
    if (!response.ok) return newerRelease?.version ?? null
    const latest = /^version:\s*['"]?([0-9.]{1,32})['"]?\s*$/m.exec(
      (await response.text()).slice(0, 4096)
    )?.[1]
    newerRelease = {
      at: Date.now(),
      version: latest && newerVersion(latest, effectiveClientVersion()) ? latest : null
    }
    return newerRelease.version
  } catch {
    return newerRelease?.version ?? null
  }
}

/** Checks public GitHub Releases in packaged, self-updatable installations. */
export function checkForAppUpdates(): void {
  if (!supportsSelfUpdate()) return
  initializeUpdater()
  if (showRecoveryOnce) {
    showRecoveryOnce = false
    return
  }
  void runUpdateCheck().catch(() => undefined)
}

/** Defer the post-game check until the player has left the results screen. */
export function markPostGameUpdateCheckPending(): void {
  postGameCheckPending = true
}

export function checkForPostGameUpdateAtLobby(): void {
  if (!postGameCheckPending) return
  postGameCheckPending = false
  checkForAppUpdates()
}

/** Reuse recent successful checks, retry failures, and keep known updates mandatory. */
export async function ensureLatestClientForMatchmaking(): Promise<void> {
  if (!supportsSelfUpdate()) return
  initializeUpdater()
  if (hasPendingUpdate()) throw requiredUpdateError()
  const hasRecentSuccess = (maxAge: number): boolean => {
    const age = Date.now() - lastSuccessfulUpdateCheck
    return lastSuccessfulUpdateCheck > 0 && age >= 0 && age < maxAge
  }
  if (hasRecentSuccess(UPDATE_CHECK_FRESH_MS)) return

  for (let attempt = 0; attempt < 2; attempt++) {
    let timeout: ReturnType<typeof setTimeout> | null = null
    let timedOut = false
    try {
      await Promise.race([
        runUpdateCheck(),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            timedOut = true
            // The provider promise can outlive the matchmaking deadline. Stop
            // presenting it as an active check so the player can try again.
            if (!hasPendingUpdate()) markUpdateFailure('Could not check for launcher updates.')
            reject(new Error('Launcher update check timed out.'))
          }, MATCHMAKING_UPDATE_CHECK_TIMEOUT_MS)
        })
      ])
      if (hasPendingUpdate()) throw requiredUpdateError()
      if (status.state !== 'error' && hasRecentSuccess(UPDATE_CHECK_GRACE_MS)) return
    } catch (error) {
      if (hasPendingUpdate()) throw requiredUpdateError()
      console.warn('[Updater] Matchmaking update check failed:', error)
    } finally {
      if (timeout) clearTimeout(timeout)
    }
    // A timed-out check is still in flight; starting another won't retry it.
    if (timedOut) break
  }
  if (hasPendingUpdate()) throw requiredUpdateError()
  if (hasRecentSuccess(UPDATE_CHECK_GRACE_MS)) {
    console.warn('[Updater] Allowing matchmaking using a successful check from this session.')
    return
  }
  throw new Error(
    'Could not verify that this launcher is up to date. Check your connection and try matchmaking again.'
  )
}
