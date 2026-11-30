import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile
} from 'node:fs/promises'
import { basename, dirname, isAbsolute, join } from 'node:path'
import { homedir } from 'node:os'
import { promisify } from 'node:util'

const unpack = promisify(execFile)
const packages = [
  ['FWGS/xash3d-fwgs', 'xash3d-fwgs-apple-arm64.tar.xz'],
  ['FWGS/cs16-client', 'CS16Client-macOS-arm64.zip']
] as const

const isFile = async (path: string): Promise<boolean> =>
  (await stat(path).catch(() => null))?.isFile() === true

export async function macGameDataRoot(selection: unknown): Promise<string> {
  if (typeof selection !== 'string' || !isAbsolute(selection))
    throw new Error('Choose a game folder.')
  const selected = await realpath(selection)
  const steam =
    basename(selected).toLowerCase() === 'steam.app'
      ? join(homedir(), 'Library/Application Support/Steam')
      : selected
  const apps = basename(steam).toLowerCase() === 'steamapps' ? steam : join(steam, 'steamapps')
  const roots = [
    basename(selected).toLowerCase() === 'cstrike' ? dirname(selected) : selected,
    join(apps, 'common/Half-Life')
  ]
  const libraries = join(apps, 'libraryfolders.vdf')
  const metadata = await stat(libraries).catch(() => null)
  if (metadata?.isFile() && metadata.size <= 1024 * 1024) {
    const text = await readFile(libraries, 'utf8')
    for (const match of text.matchAll(/^\s*"path"\s+"([^"\r\n]+)"/gm)) {
      if (isAbsolute(match[1])) roots.push(join(match[1], 'steamapps/common/Half-Life'))
    }
  }
  for (const root of roots) {
    const liblist = join(root, 'cstrike/liblist.gam')
    if (!(await isFile(liblist)) || (await stat(liblist)).size > 16384) continue
    if (!/^\s*version\s+"1\.6"\s*$/im.test(await readFile(liblist, 'utf8'))) continue
    if (
      (await isFile(join(root, 'valve/liblist.gam'))) &&
      (await isFile(join(root, 'cstrike/cstrike.wad')))
    )
      return realpath(root)
  }
  throw new Error(
    'Choose a Steam library, Half-Life installation, or cstrike folder with CS 1.6 and its sibling valve data.'
  )
}

export const macEngine = (userData: string): string => join(userData, 'games/xash3d-arm64/xash3d')

export async function macRuntimeReady(executable: string): Promise<boolean> {
  const root = dirname(executable)
  return (
    await Promise.all(
      ['xash3d', 'libxash.dylib', 'cstrike/cl_dlls/client_arm64.dylib', 'cstrike/extras.pk3'].map(
        (name) => isFile(join(root, name))
      )
    )
  ).every(Boolean)
}

async function installPackage(repo: string, name: string, stage: string): Promise<void> {
  const release = await fetch(`https://api.github.com/repos/${repo}/releases/tags/continuous`, {
    signal: AbortSignal.timeout(20000)
  })
  if (!release.ok) throw new Error(`Could not locate ${name} on GitHub (${release.status}).`)
  const asset = (await release.json()).assets?.find(
    (entry: { name: string }) => entry.name === name
  )
  if (
    !asset ||
    !/^sha256:[a-f0-9]{64}$/.test(asset.digest) ||
    !Number.isSafeInteger(asset.id) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0 ||
    asset.size > 64 * 1024 * 1024
  )
    throw new Error(`Missing verified release for ${name}.`)
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/assets/${asset.id}`, {
    headers: { Accept: 'application/octet-stream' },
    signal: AbortSignal.timeout(120000)
  })
  if (!response.ok || !response.body) throw new Error(`Could not download ${name}.`)
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.byteLength
    if (size > asset.size) throw new Error(`Unexpected size for ${name}.`)
    chunks.push(chunk)
  }
  const bytes = Buffer.concat(chunks)
  if (
    size !== asset.size ||
    'sha256:' + createHash('sha256').update(bytes).digest('hex') !== asset.digest
  )
    throw new Error(`Integrity check failed for ${name}.`)
  const archive = join(stage, name)
  await writeFile(archive, bytes, { flag: 'wx' })
  await unpack('/usr/bin/tar', ['-xf', archive, '-C', stage, '--exclude', 'config.cfg'])
  await rm(archive)
}

let installing: Promise<string> | undefined
export function prepareMacRuntime(userData: string): Promise<string> {
  if (process.platform !== 'darwin' || process.arch !== 'arm64')
    throw new Error('The macOS CS 1.6 runtime requires Apple Silicon and the arm64 launcher.')
  if (installing) return installing
  installing = install(userData).finally(() => {
    installing = undefined
  })
  return installing
}

async function install(userData: string): Promise<string> {
  const executable = macEngine(userData)
  if (await macRuntimeReady(executable)) return executable
  const parent = dirname(dirname(executable))
  await mkdir(parent, { recursive: true, mode: 0o700 })
  const stage = await mkdtemp(join(parent, '.xash-'))
  try {
    for (const [repo, name] of packages) await installPackage(repo, name, stage)
    if (!(await macRuntimeReady(join(stage, 'xash3d'))))
      throw new Error('Incomplete Xash3D release.')
    await chmod(join(stage, 'xash3d'), 0o755)
    await rename(stage, dirname(executable))
    return executable
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

export const macLaunchArgs = (dataRoot: string): string[] => [
  '-game',
  'cstrike',
  '-rodir',
  dataRoot
]
