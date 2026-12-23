import { partnerWorkerPath, partnerBasePath } from './partner-runtime'
import { requestJson } from './browser-session'

export interface BrowserPushStatus {
  supported: boolean
  available: boolean
  enabled: boolean
  blocked: boolean
}
const OPT_OUT_KEY = '16competitive.web.push-opt-out'
const AUTOMATIC_TIMEOUT_MS = 5_000

const optedOut = (): boolean => {
  try {
    return localStorage.getItem(OPT_OUT_KEY) === '1'
  } catch {
    return false
  }
}
const rememberOptOut = (off: boolean): void => {
  try {
    if (off) localStorage.setItem(OPT_OUT_KEY, '1')
    else localStorage.removeItem(OPT_OUT_KEY)
  } catch {
    /* Storage can be unavailable; the subscription change still applies. */
  }
}
const supported = (): boolean =>
  window.isSecureContext &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window

async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register(partnerWorkerPath())
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('PUSH_WORKER_UNAVAILABLE')), 10_000)
      })
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function getBrowserPushStatus(): Promise<BrowserPushStatus> {
  if (!supported()) return { supported: false, available: false, enabled: false, blocked: false }
  const config = await requestJson<{ available: boolean; publicKey: string | null }>(
    '/notifications/push/config'
  )
  const worker = await navigator.serviceWorker.getRegistration(partnerBasePath())
  const subscription = await worker?.pushManager.getSubscription()
  const enabled =
    subscription && Notification.permission === 'granted'
      ? (
          await requestJson<{ enabled: boolean }>('/notifications/push/status', {
            authenticated: true,
            init: { method: 'POST', body: JSON.stringify({ endpoint: subscription.endpoint }) }
          })
        ).enabled === true
      : false
  return {
    supported: true,
    available: config.available === true,
    enabled,
    blocked: Notification.permission === 'denied'
  }
}

async function subscribeBrowserPush(language: string): Promise<void> {
  if (!supported() || Notification.permission !== 'granted') throw new Error('PUSH_PERMISSION')
  const config = await requestJson<{ available: boolean; publicKey: string | null }>(
    '/notifications/push/config'
  )
  if (
    !config.available ||
    typeof config.publicKey !== 'string' ||
    !/^[A-Za-z0-9_-]{87}$/.test(config.publicKey)
  )
    throw new Error('PUSH_UNAVAILABLE')
  const worker = await registration()
  const bytes = Uint8Array.from(
    atob(config.publicKey.replace(/-/g, '+').replace(/_/g, '/') + '='),
    (character) => character.charCodeAt(0)
  )
  let subscription = await worker.pushManager.getSubscription()
  // Replace a subscription if the deployment deliberately rotated its VAPID key.
  const oldKey = subscription?.options.applicationServerKey
  if (
    subscription &&
    oldKey &&
    !bytes.every((value, index) => new Uint8Array(oldKey)[index] === value)
  ) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await worker.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: bytes
  })
  await requestJson('/notifications/push/subscribe', {
    authenticated: true,
    init: { method: 'POST', body: JSON.stringify({ ...subscription.toJSON(), language }) }
  })
}

/** Turns alerts on from Settings and forgets an earlier choice to turn them off. */
export async function enableBrowserPush(language: string): Promise<void> {
  await subscribeBrowserPush(language)
  rememberOptOut(false)
}

/**
 * Registers this browser for the current login when the player already allowed
 * notifications. The backend ties a subscription to one login session, so a new
 * login needs a new registration even though the browser permission remains.
 */
export async function ensureBrowserPush(language: string): Promise<boolean> {
  const register = async (): Promise<boolean> => {
    const status = await getBrowserPushStatus()
    if (status.enabled) return true
    if (!status.available || optedOut() || Notification.permission !== 'granted') return false
    await subscribeBrowserPush(language)
    return true
  }
  // Queueing waits for this, so a stalled push service must not hold it up.
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      register(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('PUSH_TIMEOUT')), AUTOMATIC_TIMEOUT_MS)
      })
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export async function disableBrowserPush(): Promise<void> {
  rememberOptOut(true)
  const worker = await navigator.serviceWorker.getRegistration(partnerBasePath())
  const subscription = await worker?.pushManager.getSubscription()
  if (!subscription) return
  await requestJson('/notifications/push/subscribe', {
    authenticated: true,
    init: { method: 'DELETE', body: JSON.stringify({ endpoint: subscription.endpoint }) }
  })
  await subscription.unsubscribe()
}
