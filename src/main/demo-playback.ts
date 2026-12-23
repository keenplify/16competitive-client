import { resolveLegacyDemo, prepareLegacyDemo } from './game/cs13-demo'
import { macGameDataRoot, macLaunchArgs } from './game/mac-xash'
import { spawn } from 'node:child_process'
import { needsApproval, startWithApproval } from './game/approved-game-start'
import { access, mkdir, open, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import {
  CUSTOM_FILE_SCAN_OVERLAP,
  customFileHashPrefix,
  demoCustomFileKeys,
  isCustomGameFile
} from '../shared/demo-custom-files'
import { createHash, randomUUID } from 'node:crypto'
import { API_BASE_URL } from './config'
import { getGameSettings, getSavedCs16Executable } from './game/game-settings'
import { resolveCs16LaunchTarget } from './game/cs16-installation'

// Downloads a replay and opens it in the player's own game. The launcher and the
// web helper's background runtime share this; neither trusts the recording to
// name a mod folder or an executable.
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object'
interface DemoTarget {
  executable: string
  argumentPrefix: string[]
  gameDirectory: string
  cwd: string
  command: '+viewdemo' | '+playdemo'
  env?: NodeJS.ProcessEnv
  legacyExecutable?: string
}

async function resolveDemoTarget(protocol: number, kind: 'admin' | 'match'): Promise<DemoTarget> {
  if (protocol === 45) return resolveLegacyDemo()
  if (protocol !== 48 && protocol !== 47) throw new Error('Unsupported GoldSrc demo protocol')
  const configured = await getSavedCs16Executable()
  if (!configured)
    throw new Error(
      kind === 'match'
        ? 'MATCH_DEMO_INSTALLATION'
        : 'Choose your Counter-Strike installation in Settings first.'
    )
  const executable = await realpath(configured)
  const target =
    process.platform === 'darwin'
      ? {
          executable,
          gameExecutable: executable,
          argumentPrefix: macLaunchArgs(
            await macGameDataRoot((await getGameSettings()).cs16FolderPath)
          )
        }
      : await resolveCs16LaunchTarget(executable)
  const gameDirectory = await realpath(join(dirname(target.gameExecutable), 'cstrike'))
  return { ...target, gameDirectory, cwd: dirname(target.gameExecutable), command: '+viewdemo' }
}

/** The service's own game files a saved demo names, read in pieces so a large demo stays off the heap. */
async function customFilesIn(demoPath: string): Promise<string[]> {
  const keys = new Set<string>()
  const file = await open(demoPath, 'r')
  try {
    const chunk = Buffer.alloc(4 * 1024 * 1024)
    let position = 0
    for (;;) {
      const { bytesRead } = await file.read(chunk, 0, chunk.length, position)
      if (!bytesRead) break
      for (const key of demoCustomFileKeys(chunk.subarray(0, bytesRead))) keys.add(key)
      if (bytesRead < chunk.length) break
      position += bytesRead - CUSTOM_FILE_SCAN_OVERLAP
    }
  } finally {
    await file.close()
  }
  return [...keys]
}

const MAX_CUSTOM_FILES = 512
const MAX_CUSTOM_FILE_BYTES = 64 * 1024 * 1024

/** Downloads one of the service's game files into the game folder unless the game already has it. */
async function prepareCustomFile(key: string, gameDirectory: string): Promise<void> {
  const present = await Promise.all(
    [gameDirectory, `${gameDirectory}_downloads`, `${gameDirectory}_addon`].map((root) =>
      access(join(root, key)).then(
        () => true,
        () => false
      )
    )
  )
  if (present.includes(true)) return
  const response = await fetch(new URL(`/fastdl/${key}`, API_BASE_URL), {
    redirect: 'error',
    signal: AbortSignal.timeout(60000)
  })
  if (!response.ok || Number(response.headers.get('content-length')) > MAX_CUSTOM_FILE_BYTES) {
    await response.body?.cancel()
    return
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length > MAX_CUSTOM_FILE_BYTES || !isCustomGameFile(key, bytes)) return
  // A content-addressed path names its own hash; other bytes are not that file.
  const promised = customFileHashPrefix(key)
  if (promised && !createHash('sha256').update(bytes).digest('hex').startsWith(promised)) return
  const destination = join(gameDirectory, key)
  await mkdir(dirname(destination), { recursive: true })
  const partial = `${destination}.${randomUUID().slice(0, 8)}.part`
  try {
    await writeFile(partial, bytes, { flag: 'wx' })
    await rename(partial, destination)
  } finally {
    await rm(partial, { force: true })
  }
}

/**
 * Puts the service's own game files a CS 1.6 demo needs (skins, player models,
 * head-tag name sprites) into the game folder when they are missing. The match
 * server had them for that match, so someone who did not play it with those
 * cosmetics lacks them and the game would refuse the demo. Each is a new file
 * under the service's own path; nothing existing is replaced. A file that
 * cannot be fetched is skipped, and the game then says which.
 */
async function prepareCustomFiles(demoPath: string, gameDirectory: string): Promise<void> {
  const keys = (await customFilesIn(demoPath)).slice(0, MAX_CUSTOM_FILES)
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < keys.length) {
      const key = keys[next++]
      await prepareCustomFile(key, gameDirectory).catch((error) =>
        console.warn('[DemoPlayback] Could not prepare a game file', error)
      )
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
}

/** What differs between the launcher and the web helper's background runtime. */
export interface DemoPlaybackHost {
  /** The signed-in account's token, or null once it is gone. */
  sessionToken(): string | null
  /** True while matchmaking or a live match owns the game. */
  busy(): boolean
  /** The API a player's own match replay is asked from. */
  matchApiUrl(): Promise<string>
  /** Public API origins of every regional server; a replay is stored on one of them. */
  regionalOrigins(): Promise<string[]>
}

let watching = false
export async function playDemo(
  id: unknown,
  kind: 'admin' | 'match',
  host: DemoPlaybackHost
): Promise<void> {
  if (typeof id !== 'string' || !uuid.test(id)) throw new Error('Invalid recording ID')
  if (watching) throw new Error('A demo is already being prepared.')
  const ensureIdle = (): void => {
    if (host.busy())
      throw new Error(
        kind === 'match'
          ? 'MATCH_DEMO_BUSY'
          : 'Leave matchmaking and finish your current match before watching a demo.'
      )
  }
  ensureIdle()
  watching = true
  let temporary: string | undefined
  try {
    const bearer = host.sessionToken()
    if (!bearer) throw new Error('Sign in first.')
    const origin = kind === 'match' ? await host.matchApiUrl() : API_BASE_URL
    const infoPath =
      kind === 'match'
        ? `/profile/matches/${id}/demo`
        : `/admin/anti-cheat/recordings/${id}/download`
    const filePath =
      kind === 'match'
        ? `/profile/matches/${id}/demo/file`
        : `/admin/anti-cheat/recordings/${id}/file`
    const demoRequest = (path: string): Promise<Response> =>
      fetch(new URL(path, origin), {
        headers: { authorization: `Bearer ${bearer}` },
        redirect: 'error',
        signal: AbortSignal.timeout(15000)
      })
    const checkPermission = async (): Promise<void> => {
      const permission = await demoRequest(
        kind === 'match' ? infoPath : '/admin/anti-cheat/demo-playback-permission'
      )
      if (!permission.ok)
        throw new Error(
          permission.status === 409
            ? kind === 'match'
              ? 'MATCH_DEMO_BUSY'
              : 'Leave matchmaking and finish your match before watching a demo.'
            : kind === 'match'
              ? permission.status === 404
                ? 'MATCH_DEMO_UNAVAILABLE'
                : 'MATCH_DEMO_ACCESS_FAILED'
              : 'Demo playback permission could not be verified.'
        )
    }
    await checkPermission()
    const response = await demoRequest(infoPath)
    if (!response.ok) throw new Error(`Demo access denied or unavailable (${response.status}).`)
    const info: unknown = await response.json()
    if (!object(info) || info.status !== 'READY' || typeof info.downloadUrl !== 'string')
      throw new Error('This recording is not ready.')
    const url = new URL(info.downloadUrl)
    const origins = new Set([
      new URL(API_BASE_URL).origin,
      ...(await host.regionalOrigins()).map((value) => new URL(value).origin)
    ])
    if (
      !origins.has(url.origin) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== filePath ||
      (url.protocol !== 'https:' && url.origin !== new URL(API_BASE_URL).origin)
    )
      throw new Error('Untrusted recording download location')
    const download = await fetch(url, {
      headers: { authorization: `Bearer ${bearer}` },
      redirect: 'error',
      signal: AbortSignal.timeout(180000)
    })
    if (!download.ok || !download.body)
      throw new Error(`Demo download failed (${download.status}).`)
    const limit = 512 * 1024 * 1024
    if (Number(download.headers.get('content-length')) > limit) {
      await download.body.cancel()
      throw new Error('Demo exceeds the 512 MB limit.')
    }
    // The HLDEMO header stores demo format at byte 8 and network protocol at
    // byte 12. Never use a mod folder or executable supplied by the recording.
    const name = `16c_review_${id.replaceAll('-', '')}_${randomUUID().slice(0, 8)}`
    const reader = download.body.getReader()
    let target: DemoTarget
    let destination: string
    try {
      let first = Buffer.alloc(0)
      while (first.length < 16) {
        const part = await reader.read()
        if (part.done) throw new Error('Truncated GoldSrc demo header')
        first = Buffer.concat([first, part.value])
      }
      if (!first.subarray(0, 8).equals(Buffer.from('HLDEMO\0\0')))
        throw new Error('Downloaded file is not a GoldSrc demo.')
      target = await resolveDemoTarget(first.readUInt32LE(12), kind)
      destination = join(target.gameDirectory, `${name}.dem`)
      const partPath = destination + '.part'
      const file = await open(partPath, 'wx', 0o600)
      temporary = partPath
      let size = 0
      try {
        let chunk: Uint8Array = first
        for (;;) {
          size += chunk.length
          if (size > limit) throw new Error('Demo exceeds the 512 MB limit.')
          let offset = 0
          while (offset < chunk.length) {
            const result = await file.write(chunk, offset, chunk.length - offset)
            if (!result.bytesWritten) throw new Error('Could not write demo')
            offset += result.bytesWritten
          }
          const next = await reader.read()
          if (next.done) break
          chunk = next.value
        }
        if (size < 544) throw new Error('Truncated GoldSrc demo.')
      } finally {
        await file.close()
      }
    } finally {
      await reader.cancel().catch(() => undefined)
    }
    ensureIdle()
    if (host.sessionToken() !== bearer) throw new Error('Session changed; open the demo again.')
    await checkPermission()
    ensureIdle()
    if (target.legacyExecutable) {
      await prepareLegacyDemo(target.legacyExecutable, target.gameDirectory)
      ensureIdle()
    } else {
      await prepareCustomFiles(temporary, target.gameDirectory)
      ensureIdle()
    }
    if (host.sessionToken() !== bearer) throw new Error('Session changed; open the demo again.')
    await rename(temporary, destination)
    temporary = undefined
    ensureIdle()
    const args = [...target.argumentPrefix, target.command, name]
    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawn(target.executable, args, {
          cwd: target.cwd,
          env: target.env,
          shell: false,
          detached: true,
          stdio: 'ignore'
        })
        child.once('error', reject)
        child.once('spawn', () => {
          child.unref()
          resolve()
        })
      })
    } catch (error) {
      // The game needs administrator rights (CS 1.3 on Windows): let Windows ask.
      if (!needsApproval(error)) throw error
      await startWithApproval(target.executable, args, target.cwd, target.env).catch(() => {
        throw new Error('MATCH_DEMO_ADMIN_DECLINED')
      })
    }
  } finally {
    watching = false
    if (temporary) await rm(temporary, { force: true })
  }
}
