import { app } from 'electron'
import { mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gunzip, gzip } from 'node:zlib'
import {
  MAX_REPLAY_HUD_BYTES,
  MAX_SAVED_REPLAYS,
  MAX_VIEWER_DEMO_BYTES,
  VIEWER_DEMO_PROTOCOLS,
  demoNetProtocol,
  savedReplaysToDrop,
  type ReplayDemo
} from '../shared/replay-viewer'

// Replays the player watched in the app, kept in the launcher's own data
// folder so they still open after the service deletes its copy. One folder
// per account: a replay belongs to the people who played the match.
const id = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const DEMO = '.dem.gz'
const HUD = '.hud.tsv'
const pack = promisify(gzip)
const unpack = promisify(gunzip)

const folder = (accountId: string): string | null =>
  id.test(accountId) ? join(app.getPath('userData'), 'replays', accountId.toLowerCase()) : null

const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

const idsIn = async (root: string): Promise<string[]> => {
  const names = await readdir(root).catch(() => [] as string[])
  return names
    .filter((name) => name.endsWith(DEMO) && id.test(name.slice(0, -DEMO.length)))
    .map((name) => name.slice(0, -DEMO.length).toLowerCase())
}

/** Deletes replays not opened for a month and the least recently used beyond the limit. */
const prune = async (root: string): Promise<string[]> => {
  const saved = await Promise.all(
    (await idsIn(root)).map(async (matchId) => ({
      matchId,
      usedAt: (await stat(join(root, `${matchId}${DEMO}`)).catch(() => null))?.mtimeMs ?? 0
    }))
  )
  const drop = new Set(savedReplaysToDrop(saved, MAX_SAVED_REPLAYS))
  for (const matchId of drop) {
    await rm(join(root, `${matchId}${DEMO}`), { force: true })
    await rm(join(root, `${matchId}${HUD}`), { force: true })
  }
  return saved.map((entry) => entry.matchId).filter((matchId) => !drop.has(matchId))
}

/** Match IDs of the replays saved for this account, after the old ones are deleted. */
export async function savedReplayIds(accountId: string | null): Promise<string[]> {
  const root = accountId && folder(accountId)
  return root ? prune(root).catch(() => []) : []
}

/** The saved replay, or null when there is none or the file is not a usable demo. */
export async function readSavedReplay(
  accountId: string | null,
  matchId: string
): Promise<ReplayDemo | null> {
  const root = accountId && folder(accountId)
  if (!root || !id.test(matchId)) return null
  const path = join(root, `${matchId.toLowerCase()}${DEMO}`)
  try {
    const demo = await unpack(await readFile(path), { maxOutputLength: MAX_VIEWER_DEMO_BYTES })
    const protocol = demoNetProtocol(demo)
    if (protocol === null || !VIEWER_DEMO_PROTOCOLS.includes(protocol)) return null
    const hud = await readFile(join(root, `${matchId.toLowerCase()}${HUD}`), 'utf8').catch(
      () => null
    )
    // The newest-used replays are the ones kept.
    const now = new Date()
    await utimes(path, now, now).catch(() => undefined)
    return {
      demo: toArrayBuffer(demo),
      hud: hud && hud.length <= MAX_REPLAY_HUD_BYTES ? hud : null
    }
  } catch {
    return null
  }
}

/** Saves a downloaded replay, then deletes the old ones and those beyond the limit. */
export async function saveReplay(
  accountId: string | null,
  matchId: string,
  replay: ReplayDemo
): Promise<void> {
  const root = accountId && folder(accountId)
  if (!root || !id.test(matchId)) return
  const name = matchId.toLowerCase()
  await mkdir(root, { recursive: true })
  // Written beside the final name and renamed, so a crash never leaves half a replay.
  const part = join(root, `${name}.part`)
  await writeFile(part, await pack(new Uint8Array(replay.demo)))
  await rename(part, join(root, `${name}${DEMO}`))
  if (replay.hud) await writeFile(join(root, `${name}${HUD}`), replay.hud, 'utf8')
  else await rm(join(root, `${name}${HUD}`), { force: true })
  await prune(root)
}
