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
  writeFile
} from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import catalog from '../../renderer/public/nextclient-compatibility.json' with { type: 'json' }

const approvedOriginals = new Set(Object.values(catalog).flat())
const gameDirectories = new Set(['cstrike', 'cstrike_hd', 'valve', 'valve_hd', 'platform'])
const rootFiles =
  /^(?:cstrike\.exe|crashpad_handler\.exe|steam_appid\.txt|language\.inf|setting_guard\.ini|user_game_config\.ini|[\w-]+\.(?:asi|dll))$/i
const excluded =
  /^(?:config\.cfg|userconfig\.cfg|autoexec\.cfg|backup|16competitive|16competitive[_.-].*|papamo[_-].*|.*\.(?:dem|log|tmp|hpk|dmp))$/i
const mini = join('cstrike', 'cl_dlls', 'client_mini.dll')
const marker = '.16competitive-nextclient-v1'
const digest = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex')

function within(parent: string, child: string): boolean {
  const path = relative(parent, child)
  return !isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep)
}

async function ordinaryDirectory(path: string): Promise<void> {
  const info = await lstat(path)
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Invalid NextClient directory')
}

async function available(path: string): Promise<boolean> {
  return lstat(path).then(
    () => true,
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return false
      throw error
    }
  )
}

async function readSmall(path: string, limit: number): Promise<Buffer> {
  const info = await lstat(path)
  if (!info.isFile() || info.isSymbolicLink() || info.size > limit)
    throw new Error('Invalid NextClient file')
  return readFile(path)
}

/** Says whether a client_mini.dll hash is a stock build of the pNextClient fork. */
export type ForkOriginalCheck = (sha256: string) => Promise<boolean>

async function seedMini(source: string, forkOriginal?: ForkOriginalCheck): Promise<Buffer> {
  await ordinaryDirectory(join(source, 'cstrike'))
  await ordinaryDirectory(join(source, 'cstrike', 'cl_dlls'))
  const current = await readSmall(join(source, mini), 32 * 1024 * 1024)
  if (approvedOriginals.has(digest(current))) return current
  // A fork build is usable too; the bridge is installed later only when one is paired with it.
  if (await forkOriginal?.(digest(current))) return current
  const managed = join(source, '16competitive')
  if (await available(join(managed, 'nextclient-install.json'))) {
    await ordinaryDirectory(managed)
    const journal = JSON.parse(
      (await readSmall(join(managed, 'nextclient-install.json'), 1024)).toString()
    )
    if (
      digest(current) === journal.customMiniSha256 &&
      (approvedOriginals.has(journal.originalMiniSha256) ||
        (typeof journal.originalMiniSha256 === 'string' &&
          (await forkOriginal?.(journal.originalMiniSha256))))
    ) {
      const original = await readSmall(
        join(managed, 'nextclient-client-mini.original.dll'),
        32 * 1024 * 1024
      )
      if (digest(original) === journal.originalMiniSha256) return original
    }
  }
  throw new Error('This NextClient build has no approved competitive installation.')
}

async function copyGame(source: string, target: string, sub = ''): Promise<void> {
  for (const entry of await readdir(join(source, sub), { withFileTypes: true })) {
    const name = entry.name.toLowerCase()
    const path = join(sub, entry.name)
    if (
      excluded.test(name) ||
      path.toLowerCase() === mini ||
      (!sub && !(entry.isDirectory() ? gameDirectories.has(name) : rootFiles.test(name)))
    )
      continue
    if (entry.isSymbolicLink()) throw new Error('A linked NextClient game file cannot be copied.')
    if (entry.isDirectory()) {
      await mkdir(join(target, path))
      await copyGame(source, target, path)
    } else if (entry.isFile()) {
      await copyFile(join(source, path), join(target, path), constants.COPYFILE_EXCL)
    }
  }
}

export async function verifyManagedNextClient(root: string, id: string): Promise<string> {
  await ordinaryDirectory(root)
  if ((await readSmall(join(root, marker), 128)).toString() !== id)
    throw new Error('Invalid competitive NextClient installation.')
  await ordinaryDirectory(join(root, 'cstrike'))
  await ordinaryDirectory(join(root, 'cstrike', 'cl_dlls'))
  for (const path of [
    'cstrike.exe',
    mini,
    'nitro_api2.dll',
    'hw.dll',
    join('cstrike', 'cl_dlls', 'client.dll')
  ]) {
    const info = await lstat(join(root, path))
    if (!info.isFile() || info.isSymbolicLink() || !info.size)
      throw new Error('Incomplete competitive NextClient installation.')
  }
  return join(root, 'cstrike.exe')
}

const pending = new Map<string, Promise<string>>()

export interface InstalledForkRelease {
  tag: string
  archiveSha256: string
  clientMiniSha256: string
}
const forkState = '.16competitive-nextclient-fork.json'

/** Which fork release a managed copy holds; null for copies made before the fork was managed. */
export async function installedForkRelease(root: string): Promise<InstalledForkRelease | null> {
  if (!(await available(join(root, forkState)))) return null
  const state = JSON.parse((await readSmall(join(root, forkState), 1024)).toString())
  if (
    typeof state?.tag !== 'string' ||
    ![state.archiveSha256, state.clientMiniSha256].every(
      (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
    )
  )
    throw new Error('Invalid NextClient release record.')
  return {
    tag: state.tag,
    archiveSha256: state.archiveSha256,
    clientMiniSha256: state.clientMiniSha256
  }
}

/** Record a release only once its stock host is in place; the record is what updates compare. */
export async function recordForkRelease(
  root: string,
  release: InstalledForkRelease
): Promise<void> {
  const stock = await readSmall(join(root, mini), 32 * 1024 * 1024)
  if (digest(stock) !== release.clientMiniSha256)
    throw new Error('NextClient release does not match its description.')
  const temporary = join(root, forkState + '.tmp')
  await writeFile(
    temporary,
    JSON.stringify({
      tag: release.tag,
      archiveSha256: release.archiveSha256,
      clientMiniSha256: release.clientMiniSha256
    })
  )
  await rename(temporary, join(root, forkState))
}

/** A fresh managed copy must hold the described release before it can be published. */
export async function markArchivedNextClient(
  root: string,
  id: string,
  release: InstalledForkRelease
): Promise<void> {
  await recordForkRelease(root, release)
  await writeFile(join(root, marker), id, { flag: 'wx' })
  await verifyManagedNextClient(root, id)
}

/** One independent Windows installation per selected game folder. Publish only complete copies. */
export async function competitiveNextClient(
  executable: string,
  storage: string,
  forkOriginal?: ForkOriginalCheck
): Promise<string> {
  const source = await realpath(dirname(executable))
  await mkdir(storage, { recursive: true })
  await ordinaryDirectory(storage)
  const parent = await realpath(storage)
  if (within(parent, source)) {
    if (
      dirname(source).toLowerCase() !== parent.toLowerCase() ||
      !/^[a-f0-9]{64}$/.test(basename(source))
    )
      throw new Error('Invalid competitive NextClient folder.')
    return verifyManagedNextClient(source, basename(source))
  }
  if (within(source, parent)) throw new Error('NextClient storage overlaps the selected game.')
  const id = digest(source.toLowerCase())
  const target = join(parent, id)
  if (await available(target)) return verifyManagedNextClient(target, id)
  const existing = pending.get(target)
  if (existing) return existing
  const task = (async () => {
    const stock = await seedMini(source, forkOriginal)
    const stage = await mkdtemp(join(parent, '.setup-'))
    try {
      await copyGame(source, stage)
      await writeFile(join(stage, mini), stock, { flag: 'wx' })
      await writeFile(join(stage, marker), id, { flag: 'wx' })
      await verifyManagedNextClient(stage, id)
      try {
        await rename(stage, target)
      } catch (error) {
        if (!(await available(target))) throw error
      }
      return await verifyManagedNextClient(target, id)
    } finally {
      await rm(stage, { recursive: true, force: true })
    }
  })()
  pending.set(target, task)
  try {
    return await task
  } finally {
    pending.delete(target)
  }
}
