import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  unlink
} from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { NextClientInstallProgress } from '../../shared/game-settings'
import {
  installedForkRelease,
  markArchivedNextClient,
  recordForkRelease,
  verifyManagedNextClient
} from './competitive-nextclient'
import {
  validateGameDistribution,
  cachedGameArchive,
  extractGameArchive,
  extractGameBase,
  type GameArchiveDistribution
} from './managed-game-archive'
import type { ForkRelease, ForkReleaseSource } from './nextclient-fork-release'

type Progress = (progress: NextClientInstallProgress) => void
/** Upper bound for an unpacked fork release; its real size is not pinned anywhere. */
const maxForkUnpackedBytes = 1024 ** 3

/** Download one fork release and unpack it into an empty directory. */
async function unpackForkRelease(
  work: string,
  release: ForkRelease,
  fork: ForkReleaseSource,
  downloaded: (bytes: number) => void,
  signal: AbortSignal
): Promise<string> {
  const archive = join(work, 'nextclient.zip')
  const files = join(work, 'nextclient')
  await fork.download(release, archive, downloaded, signal)
  await mkdir(files)
  await extractGameArchive(archive, files, maxForkUnpackedBytes, signal, undefined, false)
  await unlink(archive)
  // Check before any game folder changes: the description names the host this release ships.
  const host = await readFile(join(files, 'cstrike', 'cl_dlls', 'client_mini.dll'))
  if (createHash('sha256').update(host).digest('hex') !== release.clientMiniSha256)
    throw new Error('NextClient release does not match its description.')
  return files
}

/** Lay release files over a game folder. Each file is swapped in whole, never written in place. */
export async function applyForkFiles(from: string, to: string, sub = ''): Promise<void> {
  for (const entry of await readdir(join(from, sub), { withFileTypes: true })) {
    const path = join(sub, entry.name)
    if (entry.isDirectory()) {
      const existing = await lstat(join(to, path)).catch(() => null)
      if (existing && (!existing.isDirectory() || existing.isSymbolicLink()))
        throw new Error('NextClient update found an unexpected file.')
      if (!existing) await mkdir(join(to, path))
      await applyForkFiles(from, to, path)
    } else if (entry.isFile()) {
      const existing = await lstat(join(to, path)).catch(() => null)
      if (existing && (!existing.isFile() || existing.isSymbolicLink()))
        throw new Error('NextClient update found an unexpected file.')
      const temporary = join(to, path + '.16competitive-update.tmp')
      await copyFile(join(from, path), temporary, constants.COPYFILE_EXCL).catch(async (error) => {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        await unlink(temporary)
        await copyFile(join(from, path), temporary, constants.COPYFILE_EXCL)
      })
      await rename(temporary, join(to, path))
    }
  }
}

/**
 * The bridge journal describes the client_mini.dll an update is about to replace. Drop it, and the
 * cosmetic module it says the launcher put there, so the next launch installs the bridge afresh.
 */
async function forgetBridge(root: string): Promise<void> {
  const managed = join(root, '16competitive')
  const journalPath = join(managed, 'nextclient-install.json')
  const journal = await readFile(journalPath, 'utf8').then(
    (text) => JSON.parse(text) as { ownsCosmetic?: unknown },
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null
      throw error
    }
  )
  if (!journal) return
  if (journal.ownsCosmetic === true)
    await rm(join(root, 'papamo_cosmetic_module.dll'), { force: true })
  await rm(join(managed, 'live-session'), { recursive: true, force: true })
  await rm(join(managed, 'nextclient-client-mini.original.dll'), { force: true })
  await rm(journalPath, { force: true })
}

export async function installNextClientArchive(
  storage: string,
  distribution: GameArchiveDistribution,
  fork: ForkReleaseSource,
  progress: Progress,
  signal: AbortSignal,
  resolvePreferredOrigin?: () => Promise<string>
): Promise<string> {
  validateGameDistribution(distribution)
  signal.throwIfAborted()
  progress({ phase: 'checking_source', downloadedBytes: 0, totalBytes: distribution.sizeBytes })
  await mkdir(storage, { recursive: true })
  if (!(await lstat(storage)).isDirectory()) throw new Error('Invalid NextClient storage.')
  const parent = await realpath(storage)
  const target = join(parent, distribution.sha256)
  const existing = await lstat(target).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    return null
  })
  if (existing) return dirname(await verifyManagedNextClient(target, distribution.sha256))
  const release = await fork.latest(signal)
  if (!release) throw new Error('No NextClient release is available yet.')
  const totalBytes = distribution.sizeBytes + release.archiveSizeBytes
  const work = await mkdtemp(join(parent, '.setup-'))
  try {
    const stage = join(work, 'game')
    const archive = await cachedGameArchive(
      parent,
      work,
      distribution,
      (value) => progress({ ...value, totalBytes }),
      AbortSignal.any([signal, AbortSignal.timeout(30 * 60_000)]),
      resolvePreferredOrigin
    )
    const files = await unpackForkRelease(
      work,
      release,
      fork,
      (bytes) =>
        progress({
          phase: 'downloading',
          downloadedBytes: distribution.sizeBytes + bytes,
          totalBytes
        }),
      signal
    )
    progress({ phase: 'extracting', downloadedBytes: totalBytes, totalBytes })
    await mkdir(stage)
    try {
      await extractGameBase(archive, stage, distribution, signal)
    } catch (error) {
      if (!signal.aborted && dirname(archive) === parent)
        await unlink(archive).catch(() => undefined)
      throw error
    }
    await applyForkFiles(files, stage)
    await markArchivedNextClient(stage, distribution.sha256, release)
    signal.throwIfAborted()
    try {
      await rename(stage, target)
    } catch (error) {
      // A second launcher process can publish its own fully verified staging directory first.
      if (!(await lstat(target).catch(() => null))) throw error
    }
    const folder = dirname(await verifyManagedNextClient(target, distribution.sha256))
    if (dirname(archive) === parent) await unlink(archive).catch(() => undefined)
    return folder
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

export type NextClientUpdate = 'missing' | 'current' | 'busy' | 'updated'

/**
 * Bring the managed copy to the fork's latest release. Only release files are replaced: player
 * files in the folder, config.cfg included, are neither read nor written.
 */
export async function updateNextClientArchive(
  storage: string,
  distribution: GameArchiveDistribution,
  fork: ForkReleaseSource,
  signal: AbortSignal
): Promise<NextClientUpdate> {
  validateGameDistribution(distribution)
  const target = join(storage, distribution.sha256)
  if (!(await lstat(target).catch(() => null))) return 'missing'
  const executable = await verifyManagedNextClient(target, distribution.sha256)
  const release = await fork.latest(signal)
  if (!release) return 'current'
  const installed = await installedForkRelease(target)
  if (installed?.tag === release.tag && installed.archiveSha256 === release.archiveSha256)
    return 'current'
  const work = await mkdtemp(join(storage, '.update-'))
  try {
    const files = await unpackForkRelease(work, release, fork, () => undefined, signal)
    signal.throwIfAborted()
    // Windows refuses write access to a running program: nothing is replaced under a live game.
    const running = await open(executable, 'r+').then(
      (handle) => handle.close().then(() => false),
      (error: NodeJS.ErrnoException) => {
        if (['EBUSY', 'EPERM', 'EACCES'].includes(error.code ?? '')) return true
        throw error
      }
    )
    if (running) return 'busy'
    await forgetBridge(target)
    await applyForkFiles(files, target)
    await recordForkRelease(target, release)
    await verifyManagedNextClient(target, distribution.sha256)
    return 'updated'
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}
