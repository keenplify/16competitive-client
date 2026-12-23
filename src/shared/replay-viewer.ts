// The in-app replay viewer. The launcher and the website implement the same
// API: the recording comes from the service, and game files come from the
// player's own game folder first, then from the service.

export const REPLAY_VIEWER_CHANNELS = {
  demo: 'replay-viewer:demo',
  localGameFile: 'replay-viewer:local-game-file',
  serverGameFile: 'replay-viewer:server-game-file',
  savedMatches: 'replay-viewer:saved-matches',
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

export interface ReplayViewerApi {
  /**
   * The recording of a match this account played. A replay watched before
   * comes from this device, so it still opens after the service deleted its
   * copy; otherwise it is downloaded and saved. Rejects with a MATCH_DEMO_* code.
   */
  demo(matchId: string): Promise<ReplayDemo>
  /** Match IDs of the replays saved on this device for the signed-in account. */
  savedMatches(): Promise<string[]>
  /** A game file from the player's own Counter-Strike folder, or null when it has none. */
  localGameFile(path: string): Promise<ArrayBuffer | null>
  /** A game file streamed from the service, or null when unavailable. */
  serverGameFile(path: string): Promise<ArrayBuffer | null>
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

/** A saved replay nobody opened for this long is deleted from the device. */
export const SAVED_REPLAY_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

/**
 * The saved replays to delete: those last opened more than a month ago, and
 * then the least recently used beyond the `keep` newest.
 */
export function savedReplaysToDrop(
  saved: readonly { matchId: string; usedAt: number }[],
  keep: number,
  now = Date.now()
): string[] {
  const oldest = now - SAVED_REPLAY_MAX_AGE_MS
  const sorted = [...saved].sort((left, right) => right.usedAt - left.usedAt)
  return sorted
    .filter((entry, index) => index >= Math.max(0, keep) || entry.usedAt < oldest)
    .map((entry) => entry.matchId)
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
const REPLAY_FILE =
  /^(?:maps\/[a-z0-9_.-]+\.bsp|models\/[a-z0-9_./-]+\.mdl|sprites\/[a-z0-9_./-]+\.spr|sound\/[a-z0-9_./-]+\.wav|gfx\/env\/[a-z0-9_.-]+\.tga|[a-z0-9_.-]+\.wad)$/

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
