import { lstat, mkdir, mkdtemp, realpath, rename, rm, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { NextClientInstallProgress } from '../../shared/game-settings'
import { markArchivedNextClient, verifyManagedNextClient } from './competitive-nextclient'
import {
  validateGameDistribution,
  cachedGameArchive,
  extractGameArchive,
  type GameArchiveDistribution
} from './managed-game-archive'

type Progress = (progress: NextClientInstallProgress) => void

export async function installNextClientArchive(
  storage: string,
  distribution: GameArchiveDistribution,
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
  const work = await mkdtemp(join(parent, '.setup-'))
  try {
    const stage = join(work, 'game')
    const archive = await cachedGameArchive(
      parent,
      work,
      distribution,
      progress,
      AbortSignal.any([signal, AbortSignal.timeout(30 * 60_000)]),
      resolvePreferredOrigin
    )
    progress({
      phase: 'extracting',
      downloadedBytes: distribution.sizeBytes,
      totalBytes: distribution.sizeBytes
    })
    await mkdir(stage)
    try {
      await extractGameArchive(archive, stage, distribution.unpackedBytes, signal)
      await markArchivedNextClient(stage, distribution.sha256)
    } catch (error) {
      if (!signal.aborted && dirname(archive) === parent)
        await unlink(archive).catch(() => undefined)
      throw error
    }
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
