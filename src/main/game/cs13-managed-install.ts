import { createHash } from 'node:crypto'
import { constants, createReadStream } from 'node:fs'
import {
  copyFile,
  cp,
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile
} from 'node:fs/promises'
import { basename, dirname, join, parse } from 'node:path'
import { homedir } from 'node:os'
import type { NextClientInstallProgress } from '../../shared/game-settings'
import { cs13Adapter, LegacyInstallationError } from './adapters/cs13'
import {
  WON13_AGC_ENGINE_SHA256,
  WON13_CLIENT_SHA256,
  WON13_ENGINE_SHA256,
  WON13_OPENGL_SHA256
} from './goldsrc-client-capabilities'
import { downloadGameArchive, extractGameArchive } from './managed-game-archive'
import distribution from '../../../resources/cs13-setup/distribution.json' with { type: 'json' }
import { ensureCs13HudWad, stockCs13WadHash } from './cs13-hud-wad'

const { sha256 } = distribution
const engineFiles = new Set([
  'hl.exe',
  'hw.dll',
  'sw.dll',
  'a3dapi.dll',
  'hl_res.dll',
  'language.inf',
  'mp3dec.asi',
  'mss32.dll',
  'mssv12.asi',
  'mssv29.asi',
  'platinfo.dll',
  'sierra.inf',
  'sierrapt.dll',
  'steamvalidateuseridtickets.dll',
  'vgui.dll',
  'vgui2.dll',
  'voice_miles.dll',
  'wonauth.dll',
  'woncrypt.dll',
  'valve',
  'gldrv'
])
const privateFile =
  /^(?:config\.cfg|userconfig\.cfg|autoexec\.cfg|cached\.wad|voice_ban\.dt|custom\.hpk|16competitive(?:[_.-].*)?|backup|downloads?|screenshots?|.*\.(?:log|dem|dmp|tmp|sav))$/i
const marker = '.16competitive-won-install'

function validateModEntry(path: string): void {
  if (
    !path.startsWith('cstrk13/') ||
    (path.split('/').some((part) => part.toLowerCase() === 'cached.wad') &&
      path !== 'cstrk13/cached.wad')
  )
    throw new Error('Unexpected CS 1.3 mod archive entry')
}

async function hashFile(path: string, maxBytes: number): Promise<string | null> {
  const info = await lstat(path).catch(() => null)
  if (!info?.isFile() || info.isSymbolicLink() || info.size > maxBytes) return null
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(path)) hash.update(bytes)
  return hash.digest('hex')
}

export async function supportedWonBase(folder: string): Promise<boolean> {
  const [exe, hw, data] = await Promise.all([
    hashFile(join(folder, 'hl.exe'), 16 << 20),
    hashFile(join(folder, 'hw.dll'), 32 << 20),
    lstat(join(folder, 'valve', 'pak0.pak')).catch(() => null)
  ])
  return (
    (exe === WON13_ENGINE_SHA256 || exe === WON13_AGC_ENGINE_SHA256) &&
    hw === WON13_OPENGL_SHA256 &&
    !!data?.isFile() &&
    data.size > 0
  )
}

/** True only for a folder this installer published for the current package. */
async function hasReceipt(root: string): Promise<boolean> {
  const metadata = await lstat(root).catch(() => null)
  const receipt = join(root, marker)
  const receiptInfo = await lstat(receipt).catch(() => null)
  return (
    !!metadata?.isDirectory() &&
    !metadata.isSymbolicLink() &&
    !!receiptInfo?.isFile() &&
    receiptInfo.size === sha256.length &&
    (await readFile(receipt, 'utf8')) === sha256
  )
}

/**
 * Put back files that are missing from an installed game. Nothing that exists is replaced,
 * moved or removed, so the player's own files stay as they are.
 */
export async function copyMissingTree(source: string, target: string, depth = 0): Promise<number> {
  if (depth > 16) throw new LegacyInstallationError('installFailed')
  let restored = 0
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const from = join(source, entry.name)
    const to = join(target, entry.name)
    const existing = await lstat(to).catch(() => null)
    if (entry.isDirectory()) {
      if (!existing) await mkdir(to)
      else if (!existing.isDirectory() || existing.isSymbolicLink())
        throw new LegacyInstallationError('invalidInstallation')
      restored += await copyMissingTree(from, to, depth + 1)
    } else if (entry.isFile() && !existing) {
      try {
        await copyFile(from, to, constants.COPYFILE_EXCL)
        restored += 1
      } catch (error) {
        // Another launcher window may be restoring the same file.
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      }
    }
  }
  return restored
}

async function verifyInstalled(root: string, platform: NodeJS.Platform): Promise<void> {
  if (
    !(await hasReceipt(root)) ||
    !(await supportedWonBase(root)) ||
    (await hashFile(join(root, 'cstrk13/cl_dlls/client.dll'), 4 << 20)) !== WON13_CLIENT_SHA256
  )
    throw new LegacyInstallationError('invalidInstallation')
  await cs13Adapter.validateInstallation(root, platform)
  await ensureCs13HudWad(root)
}

/** Check known installation locations without traversing unrelated personal folders. */
export async function findWonSource(storage: string, platform: NodeJS.Platform): Promise<string> {
  const entries = await readdir(storage, { withFileTypes: true })
  const candidates: string[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[a-f0-9]{64}$/.test(entry.name)) continue
    const folder = join(storage, entry.name)
    const receipt = join(folder, marker)
    const info = await lstat(receipt).catch(() => null)
    if (info?.isFile() && info.size === 64 && (await readFile(receipt, 'utf8')) === entry.name)
      candidates.push(folder)
  }
  const drive = platform === 'win32'
    ? parse(process.env.SystemRoot || homedir()).root
    : join(process.env.WINEPREFIX || join(homedir(), '.wine'), 'drive_c')
  const programs = platform === 'win32'
    ? [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]
    : [join(drive, 'Program Files (x86)'), join(drive, 'Program Files')]
  candidates.push(join(drive, 'Sierra', 'Half-Life'), join(drive, 'Sierra', 'HalfLife'))
  for (const parent of new Set(programs)) {
    if (!parent) continue
    candidates.push(join(parent, 'Sierra', 'Half-Life'), join(parent, 'Half-Life'))
    const folders = await readdir(parent, { withFileTypes: true }).catch(() => [])
    for (const folder of folders) {
      if (folder.isDirectory() && /^AGCV[\d.]+$/i.test(folder.name))
        candidates.push(join(parent, folder.name, 'aggames', 'counterstrike'))
    }
  }
  for (const candidate of candidates) {
    if (await supportedWonBase(candidate)) return candidate
  }
  throw new LegacyInstallationError('wonRequired')
}

/** A verified mod download survives cancelling the base picker. Publish only a complete game. */
export async function installCs13(
  storage: string,
  previous: string | null,
  chooseBase: () => Promise<string | null>,
  platform: NodeJS.Platform,
  resolvePreferredOrigin?: () => Promise<string>,
  progress: (value: NextClientInstallProgress) => void = () => {}
): Promise<string | null> {
  if (platform !== 'win32' && platform !== 'linux')
    throw new LegacyInstallationError('unsupportedPlatform')
  await mkdir(storage, { recursive: true })
  const root = await realpath(storage)
  const target = join(root, sha256)
  // An installed copy that fails its check is repaired in place when it carries this
  // installer's receipt. Any other folder at that path is left alone and reported.
  let repairing = false
  if (await lstat(target).catch(() => null)) {
    try {
      await verifyInstalled(target, platform)
      return target
    } catch (error) {
      if (!(await hasReceipt(target))) throw error
      repairing = true
      console.warn('[CS13] Installed game failed its check; restoring missing files')
    }
  }
  const stage = await mkdtemp(join(root, '.setup-'))
  try {
    let archive = join(root, sha256 + '.zip')
    const signal = AbortSignal.timeout(15 * 60_000)
    if ((await hashFile(archive, distribution.sizeBytes)) !== sha256) {
      const temp = join(stage, 'game.zip')
      try {
        await downloadGameArchive(temp, distribution, progress, signal, resolvePreferredOrigin)
        progress({ phase: 'downloading', downloadedBytes: distribution.sizeBytes, totalBytes: distribution.sizeBytes })
        // Publish the completed ZIP without replacing another process's cache.
        // A stale or unrecognized cache file can stay in place; this run has
        // already verified the private download.
        try {
          await link(temp, archive)
        } catch {
          if ((await hashFile(archive, distribution.sizeBytes)) !== sha256) archive = temp
        }
      } catch {
        throw new LegacyInstallationError('installFailed')
      }
    }
    let base = repairing && (await supportedWonBase(target)) ? target : previous
    if (!base || !(await supportedWonBase(base))) {
      const selected = await chooseBase()
      if (!selected) return null
      base = ['valve', 'cstrike', 'cstrk13'].includes(basename(selected).toLowerCase())
        ? dirname(selected)
        : selected
      if (!(await supportedWonBase(base))) throw new LegacyInstallationError('wonRequired')
    }
    const game = join(stage, 'game')
    progress({ phase: 'extracting', downloadedBytes: distribution.sizeBytes, totalBytes: distribution.sizeBytes })
    await mkdir(game)
    await extractGameArchive(archive, game, distribution.unpackedBytes, signal, validateModEntry)
    if ((await hashFile(join(game, 'cstrk13', 'cached.wad'), 129636)) !== stockCs13WadHash)
      throw new LegacyInstallationError('installFailed')
    if (repairing) {
      const restored = await copyMissingTree(game, target)
      if (base !== target) {
        for (const entry of await readdir(base, { withFileTypes: true })) {
          if (!engineFiles.has(entry.name.toLowerCase())) continue
          await cp(join(base, entry.name), join(target, entry.name), {
            recursive: true,
            force: false,
            errorOnExist: false,
            filter: async (path) => {
              if (privateFile.test(basename(path)) && path !== join(base, 'valve', 'cached.wad'))
                return false
              if ((await lstat(path)).isSymbolicLink())
                throw new LegacyInstallationError('wonRequired')
              return true
            }
          })
        }
      }
      console.info('[CS13] Installed game repair finished', { restoredModFiles: restored })
      await verifyInstalled(target, platform)
      return target
    }
    for (const entry of await readdir(base, { withFileTypes: true })) {
      if (!engineFiles.has(entry.name.toLowerCase())) continue
      await cp(join(base, entry.name), join(game, entry.name), {
        recursive: true,
        force: false,
        errorOnExist: true,
        filter: async (path) => {
          // The WON base uses valve/cached.wad for its HUD before a mod is active.
          if (privateFile.test(basename(path)) && path !== join(base, 'valve', 'cached.wad'))
            return false
          if ((await lstat(path)).isSymbolicLink()) throw new LegacyInstallationError('wonRequired')
          return true
        }
      })
    }
    await writeFile(join(game, marker), sha256, { flag: 'wx' })
    await verifyInstalled(game, platform)
    try {
      await rename(game, target)
    } catch (error) {
      if (!(await lstat(target).catch(() => null))) throw error
      // Concurrent installers can finish the same immutable game while this
      // one copies the base. Accept only its completed, verified installation.
      await verifyInstalled(target, platform)
    }
    return target
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}
