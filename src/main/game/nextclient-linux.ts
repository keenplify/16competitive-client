import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  unlink,
  writeFile
} from 'node:fs/promises'
import { join } from 'node:path'
import type { NextClientInstallProgress } from '../../shared/game-settings'
import { installedForkRelease, recordForkRelease } from './competitive-nextclient'
import { extractGameTar } from './managed-game-archive'
import { applyForkFiles } from './nextclient-archive'
import type { ForkArchive, ForkReleaseSource } from './nextclient-fork-release'

/**
 * Native Linux NextClient. Supported: the fork's Linux release over a copy of Steam's native
 * Half-Life folder from the steam_legacy branch, started with nextclient.sh while Steam runs.
 * The copy keeps NextClient out of Steam's own folder, as upstream's instructions require.
 */
const marker = '.16competitive-nextclient-linux-v1'
const required = [
  'nextclient.sh',
  'cstrike.exe',
  'hw.so',
  'nitro_api2.dll',
  join('cstrike', 'liblist.gam'),
  join('cstrike', 'cl_dlls', 'client_mini.dll')
]
// Player settings and state, downloaded content, and launcher or helper files stay behind.
const skippedNames =
  /^(?:config\.cfg|userconfig\.cfg|voice_ban\.dt|steam_autocloud\.vdf|custom\.hpk|tempdecal\.wad|.*\.(?:log|dem|tmp|dmp|sav))$/i
const skippedPaths =
  /(?:^|\/)(?:16competitive|papamo)[^/]*(?:\/|$)|^cstrike_downloads\/|^platform\/config\/|\/save\//i
const digest = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex')

type Progress = (progress: NextClientInstallProgress) => void

async function copySteamGame(source: string, target: string, sub = ''): Promise<void> {
  for (const entry of await readdir(join(source, sub), { withFileTypes: true })) {
    const path = sub ? `${sub}/${entry.name}` : entry.name
    if (skippedNames.test(entry.name) || skippedPaths.test(path + (entry.isDirectory() ? '/' : '')))
      continue
    if (entry.isDirectory()) {
      await mkdir(join(target, path))
      await copySteamGame(source, target, path)
    } else if (entry.isFile()) {
      await copyFile(join(source, path), join(target, path), constants.COPYFILE_EXCL)
    }
    // Links and special files are not game content Steam ships: leave them out.
  }
}

async function unpackLinuxRelease(
  work: string,
  archive: ForkArchive,
  fork: ForkReleaseSource,
  downloaded: (bytes: number) => void,
  signal: AbortSignal
): Promise<string> {
  const path = join(work, 'nextclient.tar.gz')
  const files = join(work, 'nextclient')
  await fork.download(archive, path, downloaded, signal)
  await mkdir(files)
  await extractGameTar(path, files, 1024 ** 3, signal, {
    compression: 'gzip',
    exactSize: false,
    keepExecutable: true
  })
  await unlink(path)
  return files
}

export async function verifyLinuxNextClient(root: string, id: string): Promise<string> {
  if ((await readFile(join(root, marker), 'utf8')) !== id)
    throw new Error('Invalid Linux NextClient installation.')
  for (const path of required) {
    const info = await lstat(join(root, path))
    if (!info.isFile() || !info.size) throw new Error('Incomplete Linux NextClient installation.')
  }
  return join(root, 'nextclient.sh')
}

const record = async (root: string, tag: string, archive: ForkArchive): Promise<void> =>
  recordForkRelease(root, {
    tag,
    archiveSha256: archive.archiveSha256,
    // The release description pins only the Windows host; record the Linux one as installed.
    clientMiniSha256: digest(await readFile(join(root, 'cstrike', 'cl_dlls', 'client_mini.dll')))
  })

/** One managed copy per Steam game folder. Returns the path of its nextclient.sh. */
export async function installLinuxNextClient(
  storage: string,
  steamGame: string,
  fork: ForkReleaseSource,
  progress: Progress,
  signal: AbortSignal
): Promise<string> {
  const source = await realpath(steamGame)
  for (const path of ['hw.so', 'hl_linux', join('cstrike', 'liblist.gam')])
    if (!(await lstat(join(source, path)).catch(() => null))?.isFile())
      throw new Error('This is not a native Linux Half-Life folder with Counter-Strike.')
  await mkdir(storage, { recursive: true })
  const parent = await realpath(storage)
  const id = digest('linux:' + source)
  const target = join(parent, id)
  if (await lstat(target).catch(() => null)) return verifyLinuxNextClient(target, id)
  progress({ phase: 'checking_source', downloadedBytes: 0, totalBytes: null })
  const release = await fork.latest(signal)
  if (!release?.linux) throw new Error('No Linux NextClient release is available yet.')
  const totalBytes = release.linux.archiveSizeBytes
  const work = await mkdtemp(join(parent, '.setup-'))
  try {
    const files = await unpackLinuxRelease(
      work,
      release.linux,
      fork,
      (downloadedBytes) => progress({ phase: 'downloading', downloadedBytes, totalBytes }),
      signal
    )
    progress({ phase: 'extracting', downloadedBytes: totalBytes, totalBytes })
    const stage = join(work, 'game')
    await mkdir(stage)
    await copySteamGame(source, stage)
    signal.throwIfAborted()
    await applyForkFiles(files, stage)
    await record(stage, release.tag, release.linux)
    await writeFile(join(stage, marker), id, { flag: 'wx' })
    await verifyLinuxNextClient(stage, id)
    signal.throwIfAborted()
    await rename(stage, target)
    return await verifyLinuxNextClient(target, id)
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

/** Replace only release files when the fork has a newer Linux build; player files stay as they are. */
export async function updateLinuxNextClient(
  root: string,
  fork: ForkReleaseSource,
  signal: AbortSignal
): Promise<'current' | 'updated'> {
  const id = await readFile(join(root, marker), 'utf8')
  await verifyLinuxNextClient(root, id)
  const release = await fork.latest(signal)
  const installed = await installedForkRelease(root)
  if (
    !release?.linux ||
    (installed?.tag === release.tag && installed.archiveSha256 === release.linux.archiveSha256)
  )
    return 'current'
  const work = await mkdtemp(join(root, '..', '.update-'))
  try {
    const files = await unpackLinuxRelease(work, release.linux, fork, () => undefined, signal)
    signal.throwIfAborted()
    await applyForkFiles(files, root)
    await record(root, release.tag, release.linux)
    await verifyLinuxNextClient(root, id)
    return 'updated'
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}
