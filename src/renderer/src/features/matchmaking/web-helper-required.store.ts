import { create } from 'zustand'
import { isMacWebPlay } from '../../../../shared/web-helper-link'
import { isWebRuntime } from '../../web-runtime'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { useWebHelperPromptStore } from './web-helper-prompt.store'

/** A recent successful check is trusted so a running helper is not probed on every click. */
const FRESH_MS = 30 * 60 * 1000
/** A running helper answers within this time; only a slower or missing one opens the popup. */
const QUIET_CHECK_MS = 2500

type PromptState = ReturnType<typeof useWebHelperPromptStore.getState>

interface WebHelperRequiredState {
  open: boolean
  /** The blocked action, repeated once the helper is found. */
  pending: (() => void) | null
  verifiedAt: number
  close: () => void
}

/** Mac Web Play may be served by the desktop launcher instead of the standalone helper. */
export function webHelperDetected(state: Pick<PromptState, 'nativeReady' | 'status'>): boolean {
  return state.nativeReady || (isMacWebPlay() && state.status === 'electron')
}

export function webHelperRequiredByCommunity(): boolean {
  return isWebRuntime() && usePartnerBrandingStore.getState().branding?.requireWebHelper === true
}

/** Room endpoints pass only the server message on, so the code is looked for inside it. */
export function isWebHelperRequiredError(error: unknown): boolean {
  return error instanceof Error && error.message.includes('WEB_HELPER_REQUIRED')
}

export const useWebHelperRequiredStore = create<WebHelperRequiredState>((set) => ({
  open: false,
  pending: null,
  verifiedAt: 0,
  close: () => {
    set({ open: false, pending: null })
    // Stops a check that is still waiting for a helper that may never answer.
    useWebHelperPromptStore.getState().closeSetup()
  }
}))

useWebHelperPromptStore.subscribe((state) => {
  const required = useWebHelperRequiredStore.getState()
  // While a check runs the store still holds the previous answer, which may be out of date.
  if (!required.open || state.status === 'checking' || !webHelperDetected(state)) return
  const pending = required.pending
  useWebHelperRequiredStore.setState({ open: false, pending: null, verifiedAt: Date.now() })
  pending?.()
})

/** Opens the popup and starts looking for the helper; `retry` runs when it is found. */
export function demandWebHelper(retry?: () => void): void {
  useWebHelperRequiredStore.setState({ open: true, pending: retry ?? null, verifiedAt: 0 })
  const prompt = useWebHelperPromptStore.getState()
  if (prompt.status !== 'checking') void prompt.checkNative().catch(() => undefined)
}

/**
 * Communities can require the Web Helper for web players. Returns true when the action may
 * continue now; otherwise the popup is open and `retry` runs once the helper is found.
 * `fresh` looks for the helper again even after a recent check: starting or entering a game
 * must not trust a helper that was removed since the player joined the room.
 */
export async function ensureRequiredWebHelper(retry?: () => void, fresh = false): Promise<boolean> {
  if (!webHelperRequiredByCommunity()) return true
  const prompt = useWebHelperPromptStore.getState()
  if (
    !fresh &&
    webHelperDetected(prompt) &&
    Date.now() - useWebHelperRequiredStore.getState().verifiedAt < FRESH_MS
  )
    return true
  const check = prompt
    .checkNative()
    .then(() => webHelperDetected(useWebHelperPromptStore.getState()))
    .catch(() => false)
  const found = await Promise.race([
    check,
    new Promise<null>((resolve) => window.setTimeout(() => resolve(null), QUIET_CHECK_MS))
  ])
  if (found) {
    useWebHelperRequiredStore.setState({ verifiedAt: Date.now() })
    return true
  }
  // The check found a helper while the timer was settling. A fresh check cannot use this:
  // the store may still hold the answer from before the helper was removed.
  if (!fresh && webHelperDetected(useWebHelperPromptStore.getState())) {
    useWebHelperRequiredStore.setState({ verifiedAt: Date.now() })
    return true
  }
  useWebHelperRequiredStore.setState({ open: true, pending: retry ?? null })
  if (found === false)
    void useWebHelperPromptStore
      .getState()
      .checkNative()
      .catch(() => undefined)
  return false
}
