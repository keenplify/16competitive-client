import { execFile } from 'node:child_process'
import { readdir, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, normalize } from 'node:path'
import { promisify } from 'node:util'
import { app } from 'electron'
import { resolveServiceApiUrl } from '../matchmaking-regions'
import type { NextClientInstallProgress } from '../../shared/game-settings'
import distribution from '../../../resources/nextclient/distribution.json' with { type: 'json' }
import { verifyManagedNextClient } from './competitive-nextclient'
import { installNextClientArchive, updateNextClientArchive } from './nextclient-archive'
import { githubForkReleases } from './nextclient-fork-release'
import { isNextClientInstallation } from './windows-cosmetic-compatibility'
import { nextClientRegistryKeys, nextClientRegistryValue } from './nextclient-installer-source'

const execFileAsync = promisify(execFile)
const managedStorage = (): string => join(app.getPath('userData'), 'games', 'nextclient')
let activeDownload: AbortController | null = null

export async function installManagedNextClient(
  progress: (value: NextClientInstallProgress) => void
): Promise<string> {
  if (process.platform !== 'win32') throw new Error('NextClient setup requires Windows.')
  if (activeDownload) throw new Error('NextClient setup is already running.')
  const controller = new AbortController()
  activeDownload = controller
  try {
    return await installNextClientArchive(
      managedStorage(),
      distribution,
      githubForkReleases,
      progress,
      controller.signal,
      resolveServiceApiUrl
    )
  } finally {
    activeDownload = null
  }
}

/** Background check after startup; a running game or a failed download leaves the copy as it is. */
export async function updateManagedNextClient(): Promise<void> {
  if (process.platform !== 'win32' || activeDownload) return
  const controller = new AbortController()
  activeDownload = controller
  try {
    const result = await updateNextClientArchive(
      managedStorage(),
      distribution,
      githubForkReleases,
      AbortSignal.any([controller.signal, AbortSignal.timeout(10 * 60_000)])
    )
    if (result !== 'missing') console.info('[NextClient] update check', { result })
  } catch (error) {
    console.warn('[NextClient] update check failed', {
      reason: error instanceof Error ? error.message : String(error)
    })
  } finally {
    activeDownload = null
  }
}

export function cancelNextClientInstaller(): void {
  activeDownload?.abort()
}

const uninstallRoots = [
  'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
]

async function registryOutput(args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync('reg.exe', args, {
      windowsHide: true,
      timeout: 5_000,
      maxBuffer: 4 * 1024 * 1024
    })
    return stdout
  } catch {
    return ''
  }
}

async function registryFolders(): Promise<string[]> {
  const folders: string[] = []
  for (const root of uninstallRoots) {
    const matches = nextClientRegistryKeys(
      await registryOutput(['query', root, '/s', '/v', 'DisplayName'])
    )
    for (const key of matches) {
      const location = nextClientRegistryValue(
        await registryOutput(['query', key, '/v', 'InstallLocation']),
        'InstallLocation'
      )
      if (location) folders.push(location.replace(/^"|"$/g, ''))
      const uninstall = nextClientRegistryValue(
        await registryOutput(['query', key, '/v', 'UninstallString']),
        'UninstallString'
      )
      if (uninstall) {
        const executable = /^"([^"]+\.exe)"/i.exec(uninstall)?.[1]
        if (executable) folders.push(dirname(executable))
      }
    }
  }
  return folders
}

async function likelyFolders(): Promise<string[]> {
  const roots = [
    join(process.env.SystemDrive ?? 'C:', 'Games'),
    process.env.ProgramFiles ?? '',
    process.env['PROGRAMFILES(X86)'] ?? '',
    process.env.LOCALAPPDATA ?? ''
  ].filter(isAbsolute)
  const folders: string[] = []
  for (const root of roots) {
    const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
    for (const entry of entries.slice(0, 128)) {
      if (entry.isDirectory() && /nextclient/i.test(entry.name))
        folders.push(join(root, entry.name))
    }
  }
  return folders
}

export async function detectNextClientFolder(): Promise<string | null> {
  if (process.platform !== 'win32') return null
  const managed = join(managedStorage(), distribution.sha256)
  const executable = await verifyManagedNextClient(managed, distribution.sha256).catch(() => null)
  if (executable) return dirname(executable)
  const folders = [...(await registryFolders()), ...(await likelyFolders())]
  for (const candidate of folders) {
    const folder = normalize(
      basename(candidate).toLowerCase() === 'cstrike' ? dirname(candidate) : candidate
    )
    if (!isAbsolute(folder)) continue
    if (!(await stat(join(folder, 'cstrike.exe')).catch(() => null))?.isFile()) continue
    if (await isNextClientInstallation(folder)) return folder
  }
  return null
}
