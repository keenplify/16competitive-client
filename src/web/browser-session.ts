import { hasIncomingPartnerLogin } from './partner-login-capture'
import type { PartnerLoginContext } from '../shared/auth'
import { partnerApiOrigin } from './partner-runtime'
const TOKEN_KEY = '16competitive.web.session'
const PARTNER_LOGIN_KEY = '16competitive.web.session-partner'
const SELECTED_NODE_KEY = '16competitive.web.selected-node'

// Discard the previous identity before any API or socket can use it.
if (hasIncomingPartnerLogin()) {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(PARTNER_LOGIN_KEY)
  localStorage.removeItem('16competitive.web.auth-session')
}
let sessionToken = localStorage.getItem(TOKEN_KEY)

const sessionListeners = new Set<() => void>()
export const onWebSessionChange = (listener: () => void): (() => void) => {
  sessionListeners.add(listener)
  return () => sessionListeners.delete(listener)
}
const notifySessionChange = (): void => {
  for (const listener of sessionListeners) listener()
}

export const currentApiOrigin = (): string => partnerApiOrigin()
export const getWebSessionToken = (): string | null => sessionToken

export const getWebPartnerLogin = (): PartnerLoginContext | undefined => {
  if (!sessionToken) return undefined
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(PARTNER_LOGIN_KEY) ?? 'null')
    if (!raw || typeof raw !== 'object') return undefined
    const value = raw as Record<string, unknown>
    if (
      value &&
      typeof value.partnerId === 'string' &&
      /^[a-f0-9-]{36}$/i.test(value.partnerId) &&
      typeof value.partnerName === 'string' &&
      value.partnerName.trim() &&
      value.partnerName.length <= 128
    )
      return { partnerId: value.partnerId, partnerName: value.partnerName }
  } catch {
    /* Invalid presentation metadata is ignored. */
  }
  return undefined
}

export const setWebSessionToken = (token: string, partnerLogin?: PartnerLoginContext): void => {
  localStorage.removeItem(PARTNER_LOGIN_KEY)
  if (partnerLogin) localStorage.setItem(PARTNER_LOGIN_KEY, JSON.stringify(partnerLogin))
  const changed = sessionToken !== token
  sessionToken = token
  localStorage.setItem(TOKEN_KEY, token)
  if (changed) notifySessionChange()
}

export const clearWebSessionToken = (): void => {
  const changed = sessionToken !== null
  sessionToken = null
  localStorage.removeItem(PARTNER_LOGIN_KEY)
  localStorage.removeItem(TOKEN_KEY)
  if (changed) notifySessionChange()
}

// Another partner tab can replace the shared login. Stop the old connection
// immediately and reload its account-scoped renderer state.
window.addEventListener?.('storage', (event: StorageEvent) => {
  if (event.key !== TOKEN_KEY && event.key !== null) return
  const next = localStorage.getItem(TOKEN_KEY)
  if (next === sessionToken) return
  sessionToken = next
  notifySessionChange()
  window.location.reload()
})

// A room was created or joined before switching regional APIs. Only restore the view.
// Membership is still looked up on the destination server.
export const resumeCustomGame = window.location.hash === '#custom-game'

const consumeHandoff = async (): Promise<void> => {
  const url = new URL(window.location.href)
  if (resumeCustomGame) {
    url.hash = ''
    history.replaceState(history.state, '', url.pathname + url.search)
  }
  const promoCode = url.searchParams.get('redeem')
  if (promoCode && /^[A-Z0-9][A-Z0-9_-]{2,63}$/.test(promoCode)) {
    sessionStorage.setItem('store-promo-code', promoCode)
    const ticket = new URLSearchParams(url.hash.slice(1)).get('promo-login')
    url.searchParams.delete('redeem')
    url.hash = ''
    history.replaceState({}, '', url.pathname + url.search)
    if (ticket && /^[a-f0-9]{64}$/.test(ticket) && !hasIncomingPartnerLogin()) {
      try {
        const previous = sessionToken
        if (previous) {
          const existing = await fetch(new URL('/auth/session', location.origin), {
            headers: {authorization:'Bearer '+previous}, signal: AbortSignal.timeout(10000)
          })
          if (existing.status !== 401 || sessionToken !== previous) return
          clearWebSessionToken()
        }
        const response = await fetch(new URL('/auth/promo-login', location.origin), {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({token:ticket}), signal: AbortSignal.timeout(10000)
        })
        const data = response.ok ? await response.json() as {token?:unknown} : null
        if (typeof data?.token === 'string') setWebSessionToken(data.token)
      } catch { /* Keep the Store code for normal sign-in if the ticket cannot be exchanged. */ }
    }
  }
  const token = url.searchParams.get('handoff')
  const selectedNode = url.searchParams.get('selectedNode')
  if (selectedNode === 'automatic') localStorage.removeItem(SELECTED_NODE_KEY)
  else if (selectedNode) localStorage.setItem(SELECTED_NODE_KEY, selectedNode)
  if (!token) {
    if (selectedNode) {
      url.searchParams.delete('selectedNode')
      history.replaceState({}, '', url.pathname + url.search + url.hash)
    }
    return
  }

  try {
    const response = await fetch(new URL('/auth/web-handoff/consume', currentApiOrigin()), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(10_000)
    })
    const body: unknown = await response.json().catch(() => null)
    if (
      response.ok &&
      typeof body === 'object' &&
      body !== null &&
      typeof (body as Record<string, unknown>).token === 'string'
    ) {
      setWebSessionToken((body as { token: string }).token)
    }
  } finally {
    url.searchParams.delete('handoff')
    url.searchParams.delete('selectedNode')
    history.replaceState({}, '', url.pathname + url.search + url.hash)
  }
}

export const webHandoffReady = consumeHandoff()

export const authenticatedHeaders = (headers?: HeadersInit): Headers => {
  const result = new Headers(headers)
  if (sessionToken) result.set('authorization', `Bearer ${sessionToken}`)
  return result
}

export const requestJson = async <T>(
  path: string,
  options: {
    baseUrl?: string
    authenticated?: boolean
    init?: RequestInit
    timeoutMs?: number
    clearOnUnauthorized?: boolean
  } = {}
): Promise<T> => {
  await webHandoffReady
  const requestToken = sessionToken
  const base = options.baseUrl ?? currentApiOrigin()
  const headers = new Headers(options.init?.headers)
  if (options.authenticated) {
    if (!sessionToken) throw new Error('Authentication required')
    headers.set('authorization', `Bearer ${sessionToken}`)
  }
  if (
    options.init?.body &&
    !(options.init.body instanceof FormData) &&
    !headers.has('content-type')
  ) {
    headers.set('content-type', 'application/json')
  }

  const response = await fetch(new URL(path, `${base.replace(/\/$/, '')}/`), {
    ...options.init,
    headers,
    signal: AbortSignal.timeout(options.timeoutMs ?? 10_000)
  })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    if (
      response.status === 401 &&
      options.authenticated &&
      options.clearOnUnauthorized !== false &&
      sessionToken === requestToken
    )
      clearWebSessionToken()
    const message =
      typeof body === 'object' &&
      body !== null &&
      typeof (body as Record<string, unknown>).message === 'string'
        ? String((body as Record<string, unknown>).message)
        : typeof body === 'object' &&
            body !== null &&
            typeof (body as Record<string, unknown>).error === 'string'
          ? String((body as Record<string, unknown>).error)
          : `Request failed (${response.status})`
    const error = new Error(message) as Error & { code?: string; status?: number }
    if (
      typeof body === 'object' &&
      body !== null &&
      typeof (body as Record<string, unknown>).error === 'string'
    ) {
      error.code = String((body as Record<string, unknown>).error)
    }
    error.status = response.status
    throw error
  }
  return body as T
}

export const requestArrayBuffer = async (
  path: string,
  options: { baseUrl?: string; authenticated?: boolean; timeoutMs?: number } = {}
): Promise<ArrayBuffer> => {
  await webHandoffReady
  const base = options.baseUrl ?? currentApiOrigin()
  const requestToken = sessionToken
  const headers = new Headers()
  if (options.authenticated) {
    if (!sessionToken) throw new Error('Authentication required')
    headers.set('authorization', `Bearer ${sessionToken}`)
  }
  const response = await fetch(new URL(path, `${base.replace(/\/$/, '')}/`), {
    headers,
    signal: AbortSignal.timeout(options.timeoutMs ?? 15_000)
  })
  if (response.status === 401 && options.authenticated && sessionToken === requestToken)
    clearWebSessionToken()
  if (!response.ok) throw new Error(`Request failed (${response.status})`)
  return response.arrayBuffer()
}
