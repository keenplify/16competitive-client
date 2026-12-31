// The in-app replay viewer. The launcher and the website implement the same
// API: the recording comes from the service, and game files come from the
// player's own game folder first, then from the service.

import type { RecentGame } from './live-watch'

export const REPLAY_VIEWER_CHANNELS = {
  demo: 'replay-viewer:demo',
  localGameFile: 'replay-viewer:local-game-file',
  serverGameFile: 'replay-viewer:server-game-file',
  savedMatches: 'replay-viewer:saved-matches',
  savedGames: 'replay-viewer:saved-games',
  savedPicture: 'replay-viewer:saved-picture',
  storage: 'replay-viewer:storage',
  setStorage: 'replay-viewer:set-storage',
  exporting: 'replay-viewer:exporting'
} as const

export interface ReplayDemo {
  demo: ArrayBuffer
  /**
   * The match server's money and armor log (tab-separated rows), which HLTV
   * demos do not carry; null for older matches or when it could not be read.
   */
  hud: string | null
}

/**
 * The game a recording was made in. Its files differ between versions (CS 1.3
 * has its own player and weapon models), so they are never mixed.
 */
export type ReplayGame = 'cs16' | 'cs13'

export const isReplayGame = (value: unknown): value is ReplayGame =>
  value === 'cs16' || value === 'cs13'

/** CS 1.3 recordings use network protocol 45; 47 and 48 are CS 1.6. */
export const replayGameOfProtocol = (protocol: number | null): ReplayGame =>
  protocol === 45 ? 'cs13' : 'cs16'

/** The service address of a game file for the viewer, for that game version. */
export const replayServerFilePath = (key: string, game: ReplayGame): string =>
  game === 'cs13' ? `/replay-files/${key}?game=cs13` : `/replay-files/${key}`

export interface ReplayViewerApi {
  /**
   * The recording of a match this account played. A replay watched before
   * comes from this device, so it still opens after the service deleted its
   * copy; otherwise it is downloaded and saved. Rejects with a MATCH_DEMO_* code.
   */
  demo(matchId: string): Promise<ReplayDemo>
  /**
   * Where frames for a match's card go, known once its replay was downloaded
   * here in this session; null otherwise. Only the browser viewer has it.
   */
  cardAddress?(matchId: string): string | null
  /**
   * Each skin's held model and the first-person model that goes with it, for a
   * viewer without an account, who has no skin list. Only the browser viewer has it.
   */
  viewModels?(): Promise<Record<string, string>>
  /** Match IDs of the replays saved on this device for the signed-in account. */
  savedMatches(): Promise<string[]>
  /**
   * The saved replays as the Watch list shows them, newest first, so a match
   * stays there after the service deleted its copy.
   */
  savedGames(): Promise<RecentGame[]>
  /** A picture of a saved replay's match kept on this device (WebP), or null. */
  savedPicture(matchId: string): Promise<ArrayBuffer | null>
  /** How long saved replays are kept on this device, and how full its storage is. */
  storage(): Promise<ReplayStorageStatus>
  /** Changes how long saved replays are kept, then deletes the ones that no longer fit. */
  setStorage(preference: ReplayStoragePreference): Promise<ReplayStorageStatus>
  /** A game file from the player's own Counter-Strike folder, or null when it has none. */
  localGameFile(path: string, game?: ReplayGame): Promise<ArrayBuffer | null>
  /** A game file streamed from the service, or null when unavailable. */
  serverGameFile(path: string, game?: ReplayGame): Promise<ArrayBuffer | null>
  /** Whether "Open in game" can work here: the launcher, or the website with the web helper. */
  canOpenInGame(): Promise<boolean>
  /**
   * Says a video export is running or has ended. While one runs the launcher
   * keeps this window at full speed when it is covered or minimized; a browser
   * tab has no such control.
   */
  exporting(active: boolean): Promise<void>
}

/** GoldSrc network protocols the viewer draws: CS 1.3 (45) and CS 1.6 (47, 48). */
export const VIEWER_DEMO_PROTOCOLS = [45, 47, 48]
export const MAX_VIEWER_DEMO_BYTES = 512 * 1024 * 1024
export const MAX_REPLAY_FILE_BYTES = 64 * 1024 * 1024
export const MAX_REPLAY_HUD_BYTES = 8 * 1024 * 1024
/** Replays kept on the device per account; the least recently watched go first. */
export const MAX_SAVED_REPLAYS = 20

/** The player's own choice of how long replays stay on this device. Local only. */
export interface ReplayStoragePreference {
  /** A saved replay nobody opened for this many days is deleted. */
  keepDays: number
  /** Once the device's storage is this full, the oldest saved replays are deleted. */
  storageLimitPercent: number
}

export interface ReplayStorageStatus {
  preference: ReplayStoragePreference
  /** How full the storage holding the replays is, or null when it cannot be read. */
  usedPercent: number | null
}

export const REPLAY_KEEP_DAYS = [7, 14, 30, 60, 90] as const
export const REPLAY_STORAGE_LIMITS = [70, 80, 90, 95] as const
export const DEFAULT_REPLAY_STORAGE: ReplayStoragePreference = {
  keepDays: 30,
  storageLimitPercent: 80
}

/** The stored preference, with the default for any part that is missing or not offered. */
export function parseReplayStorage(value: unknown): ReplayStoragePreference {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const one = (list: readonly number[], candidate: unknown, fallback: number): number =>
    typeof candidate === 'number' && list.includes(candidate) ? candidate : fallback
  return {
    keepDays: one(REPLAY_KEEP_DAYS, raw.keepDays, DEFAULT_REPLAY_STORAGE.keepDays),
    storageLimitPercent: one(
      REPLAY_STORAGE_LIMITS,
      raw.storageLimitPercent,
      DEFAULT_REPLAY_STORAGE.storageLimitPercent
    )
  }
}

/** How full a storage is, in whole percent, or null when the sizes make no sense. */
export function storageUsedPercent(totalBytes: number, freeBytes: number): number | null {
  if (!(totalBytes > 0) || !(freeBytes >= 0) || freeBytes > totalBytes) return null
  return Math.round(((totalBytes - freeBytes) / totalBytes) * 100)
}

/** The bytes to delete to bring a storage back under its limit; 0 when it is under. */
export function bytesOverStorageLimit(
  totalBytes: number,
  freeBytes: number,
  limitPercent: number
): number {
  if (storageUsedPercent(totalBytes, freeBytes) === null) return 0
  return Math.max(0, Math.ceil(totalBytes - freeBytes - (totalBytes * limitPercent) / 100))
}

/**
 * The saved replays to delete, oldest first in each step:
 * 1. those not opened for `keepDays`,
 * 2. those beyond the `keep` most recently used,
 * 3. while the storage is over its limit, more of the oldest until `bytesToFree`
 *    is covered. The most recently opened one always stays, or a nearly full
 *    disk would delete every replay the moment it was saved.
 */
export function savedReplaysToDrop(
  saved: readonly { matchId: string; usedAt: number; bytes?: number }[],
  keep: number,
  options: { now?: number; keepDays?: number; bytesToFree?: number } = {}
): string[] {
  const now = options.now ?? Date.now()
  const oldest = now - (options.keepDays ?? DEFAULT_REPLAY_STORAGE.keepDays) * 24 * 60 * 60 * 1000
  const sorted = [...saved].sort((left, right) => right.usedAt - left.usedAt)
  const dropped = new Set(
    sorted.filter((entry, index) => index >= Math.max(0, keep) || entry.usedAt < oldest)
  )
  let toFree = options.bytesToFree ?? 0
  for (const entry of dropped) toFree -= entry.bytes ?? 0
  for (let index = sorted.length - 1; index > 0 && toFree > 0; index--) {
    const entry = sorted[index]
    if (dropped.has(entry)) continue
    dropped.add(entry)
    toFree -= entry.bytes ?? 0
  }
  return sorted.filter((entry) => dropped.has(entry)).map((entry) => entry.matchId)
}

/** The HUD log's address: beside the demo download on the same API node. */
export function replayHudUrl(demoUrl: URL): URL | null {
  if (!/\/demo\/file$/.test(demoUrl.pathname)) return null
  const url = new URL(demoUrl)
  url.pathname = url.pathname.replace(/\/demo\/file$/, '/demo/hud')
  return url
}

/** The log's text, or null when the response is not a usable log. */
export async function readReplayHud(response: Response): Promise<string | null> {
  if (!response.ok) {
    await response.body?.cancel()
    return null
  }
  if (Number(response.headers.get('content-length')) > MAX_REPLAY_HUD_BYTES) {
    await response.body?.cancel()
    return null
  }
  const text = await response.text()
  return text.length <= MAX_REPLAY_HUD_BYTES ? text : null
}

// The kinds of game file the viewer draws or plays. The API serves the same
// list (src/replays/replay-game-files.ts in the backend); configs, plugins and
// binaries never qualify.
// Two text kinds are sprite layouts: `sprites/hud.txt` and each weapon's
// `sprites/weapon_<name>.txt` say where the HUD's digits and icons sit in the
// sprite sheets. Without them the viewer draws no HUD and no kill icons.
// `sound/sentences.txt` names the sound of each radio line; without it the
// viewer plays none of them but the announcer's.
const REPLAY_FILE =
  /^(?:maps\/[a-z0-9_.-]+\.bsp|models\/[a-z0-9_./-]+\.mdl|sprites\/[a-z0-9_./-]+\.spr|sprites\/(?:hud|weapon_[a-z0-9_]+)\.txt|sound\/[a-z0-9_./-]+\.wav|sound\/sentences\.txt|gfx\/env\/[a-z0-9_.-]+\.tga|[a-z0-9_.-]+\.wad)$/

/** The file's game path in lower case, or null when the viewer may not ask for it. */
export function replayFileKey(path: unknown): string | null {
  if (typeof path !== 'string') return null
  const key = path.replace(/\\/g, '/').toLowerCase()
  if (key.length > 200 || !REPLAY_FILE.test(key)) return null
  if (key.split('/').some((part) => !part || part === '.' || part === '..')) return null
  return key
}

/** The demo's network protocol when it is a GoldSrc demo, else null. */
export function demoNetProtocol(bytes: Uint8Array): number | null {
  if (bytes.length < 544) return null
  if (String.fromCharCode(...bytes.subarray(0, 8)) !== 'HLDEMO\0\0') return null
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(12, true)
}

const CLASSIC_WEAPONS: ReadonlySet<string> = new Set(
  (
    'glock18 usp p228 deagle fiveseven elite m3 xm1014 tmp mac10 mp5navy ump45 p90 famas galil ' +
    'ak47 m4a1 sg552 aug scout awp g3sg1 sg550 m249 knife hegrenade flashbang smokegrenade'
  ).split(' ')
)
const CLASSIC_CHARACTERS: Readonly<Record<string, string>> = {
  player_ct: 'urban',
  player_t: 'terror'
}

/**
 * The stock file Classic Mode shows instead of a skin's model, or null when the
 * path is not a skin. Follows the game plugin (`classic_map` in
 * competitive_classic.inc). A recording does not say which stock class was under a
 * custom character, so each team gets its default one.
 */
export function classicReplayFile(path: string): string | null {
  const match = /^models\/16competitive\/([a-z0-9_]+)\/[^/]+\/([pvw])(t?)\.mdl$/i.exec(
    path.replace(/\\/g, '/')
  )
  if (!match) return null
  const [, folder, kind, texture] = match
  const key = folder.toLowerCase()
  const character = CLASSIC_CHARACTERS[key]
  if (character) return `models/player/${character}/${character}${texture}.mdl`
  if (!CLASSIC_WEAPONS.has(key)) return null
  return `models/${kind.toLowerCase()}_${key === 'mp5navy' ? 'mp5' : key}${texture}.mdl`
}
