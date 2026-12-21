import { resolveLegacyDemo, prepareLegacyDemo } from './game/cs13-demo'
import { macGameDataRoot, macLaunchArgs } from './game/mac-xash'
import { spawn } from 'node:child_process'
import { open, realpath, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { getSessionToken } from './auth'
import { API_BASE_URL } from './config'
import { getGameSettings, getSavedCs16Executable } from './game/game-settings'
import { resolveCs16LaunchTarget } from './game/cs16-installation'
import { resolvePreferredMatchmakingApiUrl, getMatchmakingNodes } from './matchmaking-regions'
import { matchmakingConnection } from './matchmaking'
import type { AdminDemoList } from '../shared/admin-demos'
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object'
const token = (): string => {
  const value = getSessionToken()
  if (!value) throw new Error('Sign in first.')
  return value
}
async function request(path: string, bearer: string): Promise<Response> {
  return fetch(new URL(path, API_BASE_URL), {
    headers: { authorization: `Bearer ${bearer}` },
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  })
}
export async function listAdminDemos(page: unknown): Promise<AdminDemoList | null> {
  if (!Number.isInteger(page) || Number(page) < 1 || Number(page) > 100000)
    throw new Error('Invalid page')
  const response = await request(`/admin/anti-cheat/recordings?page=${page}`, token())
  if (response.status === 403) return null
  if (!response.ok) throw new Error(`Could not load admin demos (${response.status}).`)
  const data: unknown = await response.json()
  if (
    !object(data) ||
    typeof data.hasMore !== 'boolean' ||
    !Array.isArray(data.recordings) ||
    data.recordings.length > 25 ||
    !data.recordings.every(
      (row) =>
        object(row) &&
        typeof row.id === 'string' &&
        uuid.test(row.id) &&
        typeof row.matchId === 'string' &&
        uuid.test(row.matchId) &&
        typeof row.username === 'string' &&
        typeof row.status === 'string' &&
        typeof row.requestedAt === 'string' &&
        (row.sizeBytes === null || typeof row.sizeBytes === 'number')
    )
  )
    throw new Error('Invalid demo list response')
  return data as unknown as AdminDemoList
}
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

let watching = false
export async function watchAdminDemo(id: unknown): Promise<void> {
  return watchDemo(id, 'admin')
}
export async function watchMatchDemo(id: unknown): Promise<void> {
  return watchDemo(id, 'match')
}
async function watchDemo(id: unknown, kind: 'admin' | 'match'): Promise<void> {
  if (typeof id !== 'string' || !uuid.test(id)) throw new Error('Invalid recording ID')
  if (watching) throw new Error('A demo is already being prepared.')
  const ensureIdle = (): void => {
    if (matchmakingConnection.isBusyForDemo())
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
    const bearer = token()
    const origin = kind === 'match' ? await resolvePreferredMatchmakingApiUrl() : API_BASE_URL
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
      ...(await getMatchmakingNodes()).map((node) => new URL(node.publicApiUrl).origin)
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
    if (getSessionToken() !== bearer) throw new Error('Session changed; open the demo again.')
    await checkPermission()
    ensureIdle()
    if (target.legacyExecutable) {
      await prepareLegacyDemo(target.legacyExecutable, target.gameDirectory)
      ensureIdle()
    }
    if (getSessionToken() !== bearer) throw new Error('Session changed; open the demo again.')
    await rename(temporary, destination)
    temporary = undefined
    ensureIdle()
    await new Promise<void>((resolve, reject) => {
      const child = spawn(target.executable, [...target.argumentPrefix, target.command, name], {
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
  } finally {
    watching = false
    if (temporary) await rm(temporary, { force: true })
  }
}
