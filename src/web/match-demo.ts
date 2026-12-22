// Replays on the website. The web helper opens a replay in the player's game.
// When it cannot (no helper, no saved game folder, a helper failure), the API
// still supplies the recording, so the page saves the .dem file instead.

/** Helper answers a download would not fix. */
const FINAL_CODES = ['MATCH_DEMO_BUSY', 'MATCH_DEMO_UNAVAILABLE']
/** Thrown after the recording was saved as a file; the page shows it as a notice, not a failure. */
export const MATCH_DEMO_DOWNLOADED = 'MATCH_DEMO_DOWNLOADED'
const MAX_DEMO_BYTES = 512 * 1024 * 1024

export interface WebDemoHost {
  /** Asks the web helper to open the replay. Rejects with a MATCH_DEMO_* code when it has one. */
  openInGame(matchId: string): Promise<void>
  /** `GET /profile/matches/:id/demo` for the signed-in account. */
  info(matchId: string): Promise<unknown>
  /** Fetches the recording with the account's authorization. */
  download(url: string): Promise<Response>
  save(file: Blob, name: string): void
  /** The API in use, and whether another origin is one of the service's regional APIs. */
  apiOrigin(): string
  trustedOrigin(origin: string): boolean
}

export function demoErrorCode(error: unknown): string | null {
  const values = [
    error instanceof Error ? error.message : typeof error === 'string' ? error : '',
    error && typeof error === 'object' && 'diagnosticCode' in error
      ? String(error.diagnosticCode)
      : ''
  ]
  for (const value of values) {
    const code = /MATCH_DEMO_[A-Z0-9_]+/.exec(value)?.[0]
    if (code) return code
  }
  return null
}

/** The address the recording may be fetched from, or null when the answer is not acceptable. */
export function demoDownloadUrl(
  info: unknown,
  matchId: string,
  apiOrigin: string,
  trustedOrigin: (origin: string) => boolean
): string | null {
  if (!info || typeof info !== 'object') return null
  const value = info as Record<string, unknown>
  if (value.status !== 'READY' || typeof value.downloadUrl !== 'string') return null
  if (typeof value.sizeBytes === 'number' && value.sizeBytes > MAX_DEMO_BYTES) return null
  let url: URL
  try {
    url = new URL(value.downloadUrl)
  } catch {
    return null
  }
  // The account's token travels with this request, so only the service's own APIs qualify.
  const own = url.origin === new URL(apiOrigin).origin
  if (
    (!own && (url.protocol !== 'https:' || !trustedOrigin(url.origin))) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== `/profile/matches/${matchId}/demo/file`
  )
    return null
  return url.toString()
}

const MATCH_ID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

export async function watchDemoOnWeb(matchId: string, host: WebDemoHost): Promise<void> {
  if (!MATCH_ID.test(matchId)) throw new Error('Invalid match')
  try {
    await host.openInGame(matchId)
    return
  } catch (error) {
    const code = demoErrorCode(error)
    if (code && FINAL_CODES.includes(code)) throw new Error(code)
  }
  const { file } = await fetchDemoOnWeb(matchId, host)
  host.save(file, `16c_${matchId.replaceAll('-', '').slice(0, 12)}.dem`)
  throw new Error(MATCH_DEMO_DOWNLOADED)
}

/** The recording of a match this account played, checked to be a GoldSrc demo. */
export async function fetchDemoOnWeb(
  matchId: string,
  host: Pick<WebDemoHost, 'info' | 'download' | 'apiOrigin' | 'trustedOrigin'>
): Promise<{ file: Blob; url: URL }> {
  if (!MATCH_ID.test(matchId)) throw new Error('Invalid match')
  let info: unknown
  try {
    info = await host.info(matchId)
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error ? error.status : null
    throw new Error(
      status === 409
        ? 'MATCH_DEMO_BUSY'
        : status === 404
          ? 'MATCH_DEMO_UNAVAILABLE'
          : 'MATCH_DEMO_ACCESS_FAILED'
    )
  }
  const url = demoDownloadUrl(info, matchId, host.apiOrigin(), host.trustedOrigin)
  if (!url) throw new Error('MATCH_DEMO_UNAVAILABLE')
  const response = await host.download(url)
  if (!response.ok)
    throw new Error(response.status === 409 ? 'MATCH_DEMO_BUSY' : 'MATCH_DEMO_UNAVAILABLE')
  if (Number(response.headers.get('content-length')) > MAX_DEMO_BYTES)
    throw new Error('MATCH_DEMO_UNAVAILABLE')
  const file = await response.blob()
  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  if (
    file.size < 544 ||
    file.size > MAX_DEMO_BYTES ||
    String.fromCharCode(...header) !== 'HLDEMO\0\0'
  )
    throw new Error('MATCH_DEMO_UNAVAILABLE')
  return { file, url: new URL(url) }
}
