/**
 * Remembers this tab's verified Web Helper connection across a page reload.
 *
 * Checking the helper opens an app link, and a browser opens only one app link
 * without a click. A reload that checked the helper again left none for the
 * automatic game start that follows a match transfer, so the game never opened.
 * The record lives in sessionStorage: one tab, one origin, gone when the tab closes.
 */
export interface HelperChannel {
  port: number
  token: string
  origin: string
}

export interface RememberedHelper {
  fingerprint: string
  version: string
  until: number
  channel: HelperChannel
}

/** Null when the browser blocks storage: nothing is kept and every page load checks again. */
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null

const KEY = '16competitive.web.helper-bridge'
/** Never trust a stored record for longer than the page itself trusts a check. */
export const HELPER_MEMORY_MS = 6 * 60 * 60_000

/** The web session is compared by digest so the token is not stored a second time. */
export async function sessionFingerprint(session: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function rememberHelper(store: Store, helper: RememberedHelper): void {
  try {
    store?.setItem(KEY, JSON.stringify(helper))
  } catch {
    /* Storage can be full or blocked; the next page load checks the helper again. */
  }
}

export function forgetHelper(store: Store): void {
  try {
    store?.removeItem(KEY)
  } catch {
    /* Nothing was kept. */
  }
}

/** The stored record for this origin, or null when it is missing, malformed or expired. */
export function recallHelper(store: Store, origin: string, now: number): RememberedHelper | null {
  let value: unknown
  try {
    value = JSON.parse(store?.getItem(KEY) ?? 'null')
  } catch {
    return null
  }
  if (!value || typeof value !== 'object') return null
  const { fingerprint, version, until, channel } = value as Partial<RememberedHelper>
  if (
    typeof fingerprint !== 'string' ||
    !/^[0-9a-f]{64}$/.test(fingerprint) ||
    typeof version !== 'string' ||
    version.length === 0 ||
    version.length > 128 ||
    typeof until !== 'number' ||
    !Number.isFinite(until) ||
    until <= now ||
    until > now + HELPER_MEMORY_MS ||
    !channel ||
    typeof channel !== 'object' ||
    !Number.isInteger(channel.port) ||
    channel.port < 49152 ||
    channel.port > 65535 ||
    typeof channel.token !== 'string' ||
    !/^[0-9a-f]{64}$/.test(channel.token) ||
    channel.origin !== origin
  )
    return null
  return {
    fingerprint,
    version,
    until,
    channel: { port: channel.port, token: channel.token, origin: channel.origin }
  }
}

/**
 * Tracks whether the browser is likely to open another app link without a click.
 * It opens one, then waits for the player to click or press a key before the next.
 */
export class AppLinkBudget {
  private lastLink = 0
  private lastInput = 0

  noteInput(now: number): void {
    this.lastInput = now
  }

  /** Records an app link and says whether the browser probably dropped it. */
  open(now: number): boolean {
    const spent = this.lastLink > 0 && this.lastInput <= this.lastLink
    this.lastLink = now
    return spent
  }
}
