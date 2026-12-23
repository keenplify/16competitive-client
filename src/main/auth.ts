import { beforeProtectedRead } from './launcher-visibility'
import { linkDownloadPartner } from './partner-attribution'
import { validateSteamAuthorizationUrl } from '../shared/auth'
import type {
  AuthCredentials,
  AuthSession,
  PasswordChangeCredentials,
  PasswordChangeResult,
  FlagChangeResult,
  ChatTranslationLanguage,
  ChatTranslationPreference,
  RegistrationCredentials,
  SocialAuthProvider,
  SocialAuthResult,
  SocialConnections,
  DiscordNotificationStatus,
  ReferralStatus,
  UsernameAvailability,
  UsernameChangeResult
} from '../shared/auth'
import { API_BASE_URL } from './config'
import { app, safeStorage, shell } from 'electron'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { serverClockNow, syncServerClock } from '../shared/server-clock'

const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,32}$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SOCIAL_POLL_INTERVAL_MS = 1_250
const SOCIAL_LOGIN_MAX_MS = 10 * 60 * 1000

const fetchWithServerClock = async (...args: Parameters<typeof fetch>): Promise<Response> => {
  const response = await globalThis.fetch(...args)
  const serverDate = response.headers.get('date')
  if (serverDate) syncServerClock(serverDate)
  return response
}

interface BackendAuthResponse {
  token: string
  expiresAt: string
  player: {
    id: string
    username: string
    email: string | null
    mmr: number
    level?: number
    levelTitle?: string
    xpIntoLevel?: number
    xpForNextLevel?: number
    points: number
    flagCountryCode: string | null
    createdAt: string
    hasPassword: boolean
  }
}

interface BackendErrorResponse {
  error?: unknown
  message?: unknown
}

interface BackendSocialStartResponse {
  authorizationUrl: string
  pollToken: string
  expiresAt: string
}

interface BackendSocialEmailRequiredResponse {
  pending: true
  requiresEmail: true
}

interface BackendSocialPasswordRequiredResponse {
  pending: true
  requiresPassword: true
  email: string
}

interface UsernameStatus {
  requiresUsernameSetup: boolean
  usernameChangeAvailableAt: string | null
}

interface ActiveSocialAuthorization {
  provider: SocialAuthProvider
  url: string
  expiresAt: number
}

let sessionToken: string | null = null
let sessionUsername: string | null = null
let sessionPlayerId: string | null = null
let activeSocialAuthorization: ActiveSocialAuthorization | null = null
const tokenPath = () => join(app.getPath('userData'), 'session-token.bin')
const persistToken = async (token: string) => {
  if (safeStorage.isEncryptionAvailable()) {
    await writeFile(tokenPath(), safeStorage.encryptString(token), { mode: 0o600 })
  }
}

/** Main-process-only access for startup branding before renderer session restoration. */
export const readStoredSessionToken = async (): Promise<string | null> => {
  try {
    const encrypted = await readFile(tokenPath())
    await beforeProtectedRead()
    if (!safeStorage.isEncryptionAvailable()) return null
    return safeStorage.decryptString(encrypted)
  } catch {
    return null
  }
}

export const getSessionToken = (): string | null => sessionToken
export const getSessionUsername = (): string | null => sessionUsername
export const getSessionPlayerId = (): string | null => sessionPlayerId
export const clearSessionToken = (): void => {
  sessionToken = null
  sessionUsername = null
  sessionPlayerId = null
  void unlink(tokenPath()).catch(() => undefined)
}

const validateUsername = (value: unknown): string => {
  if (typeof value !== 'string' || !USERNAME_PATTERN.test(value)) {
    throw new Error('Username must be 3–32 characters using letters, numbers, or underscores')
  }
  return value
}

const validateCredentials = (
  value: unknown,
  action: 'login' | 'register'
): AuthCredentials | RegistrationCredentials => {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Invalid authentication request')
  }

  const { email, username, password } = value as Record<string, unknown>
  const validUsername = validateUsername(username)

  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new Error('Password must be 8–128 characters')
  }

  if (action === 'register' && email !== undefined) {
    if (typeof email !== 'string' || email.length > 254 || !EMAIL_PATTERN.test(email)) {
      throw new Error('Enter a valid email address')
    }

    return { username: validUsername, email, password }
  }

  return { username: validUsername, password }
}

const validatePasswordChange = (value: unknown): PasswordChangeCredentials => {
  if (typeof value !== 'object' || value === null) {
    throw new Error('Invalid password change request')
  }
  const { currentPassword, newPassword } = value as Record<string, unknown>
  if (
    currentPassword !== undefined &&
    (typeof currentPassword !== 'string' ||
      currentPassword.length < 1 ||
      currentPassword.length > 128)
  ) {
    throw new Error('Verify password is invalid')
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
    throw new Error('New password must be 8–128 characters')
  }
  return {
    ...(typeof currentPassword === 'string' ? { currentPassword } : {}),
    newPassword
  }
}

const validateSocialProvider = (value: unknown): SocialAuthProvider => {
  if (value !== 'google' && value !== 'facebook' && value !== 'discord' && value !== 'steam') {
    throw new Error('Invalid social login provider')
  }
  return value
}

const isAuthResponse = (value: unknown): value is BackendAuthResponse => {
  if (typeof value !== 'object' || value === null) return false

  const response = value as Record<string, unknown>
  const player = response.player

  return (
    typeof response.token === 'string' &&
    response.token.length > 0 &&
    typeof response.expiresAt === 'string' &&
    typeof player === 'object' &&
    player !== null &&
    typeof (player as Record<string, unknown>).id === 'string' &&
    typeof (player as Record<string, unknown>).username === 'string' &&
    ((player as Record<string, unknown>).email === null ||
      typeof (player as Record<string, unknown>).email === 'string') &&
    typeof (player as Record<string, unknown>).mmr === 'number' &&
    ((player as Record<string, unknown>).level === undefined ||
      (Number.isInteger((player as Record<string, unknown>).level) &&
        Number((player as Record<string, unknown>).level) >= 1 &&
        Number((player as Record<string, unknown>).level) <= 40)) &&
    ((player as Record<string, unknown>).levelTitle === undefined ||
      typeof (player as Record<string, unknown>).levelTitle === 'string') &&
    ((player as Record<string, unknown>).xpIntoLevel === undefined ||
      (Number.isInteger((player as Record<string, unknown>).xpIntoLevel) &&
        Number((player as Record<string, unknown>).xpIntoLevel) >= 0 &&
        Number((player as Record<string, unknown>).xpIntoLevel) <= 6_700)) &&
    ((player as Record<string, unknown>).xpForNextLevel === undefined ||
      (Number.isInteger((player as Record<string, unknown>).xpForNextLevel) &&
        Number((player as Record<string, unknown>).xpForNextLevel) >= 1_300 &&
        Number((player as Record<string, unknown>).xpForNextLevel) <= 6_700)) &&
    typeof (player as Record<string, unknown>).points === 'number' &&
    ((player as Record<string, unknown>).flagCountryCode === null ||
      (typeof (player as Record<string, unknown>).flagCountryCode === 'string' &&
        /^[A-Z]{2}$/.test((player as Record<string, unknown>).flagCountryCode as string))) &&
    typeof (player as Record<string, unknown>).createdAt === 'string' &&
    typeof (player as Record<string, unknown>).hasPassword === 'boolean'
  )
}

const isSocialStartResponse = (value: unknown): value is BackendSocialStartResponse => {
  if (typeof value !== 'object' || value === null) return false
  const response = value as Record<string, unknown>
  return (
    typeof response.authorizationUrl === 'string' &&
    typeof response.pollToken === 'string' &&
    response.pollToken.length >= 32 &&
    typeof response.expiresAt === 'string'
  )
}

const isSocialEmailRequiredResponse = (
  value: unknown
): value is BackendSocialEmailRequiredResponse =>
  typeof value === 'object' &&
  value !== null &&
  (value as Record<string, unknown>).pending === true &&
  (value as Record<string, unknown>).requiresEmail === true

const isSocialPasswordRequiredResponse = (
  value: unknown
): value is BackendSocialPasswordRequiredResponse =>
  typeof value === 'object' &&
  value !== null &&
  (value as Record<string, unknown>).pending === true &&
  (value as Record<string, unknown>).requiresPassword === true &&
  typeof (value as Record<string, unknown>).email === 'string'

const isSocialConnections = (value: unknown): value is SocialConnections => {
  if (typeof value !== 'object' || value === null) return false
  const connections = value as Record<string, unknown>
  return ['google', 'facebook', 'discord', 'steam'].every((provider) => {
    const connection = connections[provider]
    if (typeof connection !== 'object' || connection === null) return false
    const state = connection as Record<string, unknown>
    return (
      typeof state.connected === 'boolean' &&
      (state.email === null || typeof state.email === 'string')
    )
  })
}

const isUsernameStatus = (value: unknown): value is UsernameStatus => {
  if (typeof value !== 'object' || value === null) return false
  const status = value as Record<string, unknown>
  return (
    typeof status.requiresUsernameSetup === 'boolean' &&
    (status.usernameChangeAvailableAt === null ||
      typeof status.usernameChangeAvailableAt === 'string')
  )
}

const getErrorMessage = (value: unknown, status: number): string => {
  if (typeof value === 'object' && value !== null) {
    const { message } = value as BackendErrorResponse
    if (typeof message === 'string' && message.length > 0) return message
  }

  return `Authentication failed (${status})`
}

const fetchUsernameStatus = async (token: string): Promise<UsernameStatus> => {
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/username/status`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)
  if (!response) throw new Error('Could not reach the authentication server')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  if (!isUsernameStatus(body)) throw new Error('The server returned invalid username status')
  return body
}

const acceptAuthResponse = async (body: BackendAuthResponse): Promise<AuthSession> => {
  sessionToken = body.token
  sessionUsername = body.player.username
  sessionPlayerId = body.player.id
  await (await import('./game/game-settings')).getGameSettings().catch(() => {
    console.warn('[Crosshair] account preferences could not be restored during sign-in')
  })
  if (sessionToken !== body.token) throw new Error('Session changed.')
  await persistToken(sessionToken)
  await linkDownloadPartner(sessionToken, body.player.id)
  const usernameStatus = await fetchUsernameStatus(sessionToken)

  return {
    expiresAt: body.expiresAt,
    player: { ...body.player, ...usernameStatus }
  }
}

/** Accept a single-use PWA handoff after its response has been validated. */
export const acceptWebPlayHandoff = async (body: unknown): Promise<AuthSession> => {
  if (!isAuthResponse(body)) throw new Error('The web handoff returned an invalid session')
  return acceptAuthResponse(body)
}

/** Memory-only browser identity. Never restore or persist a desktop login here. */
export const acceptNativeHelperSession = async (token: unknown): Promise<void> => {
  if (
    !process.argv.includes('--native-helper-runtime') ||
    typeof token !== 'string' ||
    token.length < 20 ||
    token.length > 8192 ||
    !/^[!-~]+$/.test(token)
  )
    throw new Error('Invalid helper authentication')
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/session`, {
    headers: { authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(10_000)
  })
  const body: unknown = await response.json()
  if (!response.ok || !body || typeof body !== 'object' || !isAuthResponse({ ...body, token }))
    throw new Error('Helper session expired')
  const auth = { ...body, token } as BackendAuthResponse
  sessionToken = token
  sessionUsername = auth.player.username
  sessionPlayerId = auth.player.id
}

const delay = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds))

const validateAuthorizationUrl = (value: string): URL => {
  let authorizationUrl: URL
  try {
    authorizationUrl = new URL(value)
  } catch {
    throw new Error('The authentication server returned an invalid authorization URL')
  }
  if (
    authorizationUrl.protocol !== 'https:' ||
    authorizationUrl.username ||
    authorizationUrl.password
  ) {
    throw new Error('The authentication server returned an unsafe authorization URL')
  }
  return authorizationUrl
}

const socialDeadline = (expiresAt: string): number => {
  const serverExpiry = Date.parse(expiresAt)
  return Math.min(
    Number.isFinite(serverExpiry) ? serverExpiry : serverClockNow() + SOCIAL_LOGIN_MAX_MS,
    serverClockNow() + SOCIAL_LOGIN_MAX_MS
  )
}

const activateSocialAuthorization = (
  provider: SocialAuthProvider,
  authorizationUrl: string,
  expiresAt: string
): ActiveSocialAuthorization => {
  const active = {
    provider,
    url:
      provider === 'steam'
        ? validateSteamAuthorizationUrl(authorizationUrl)
        : validateAuthorizationUrl(authorizationUrl).toString(),
    expiresAt: socialDeadline(expiresAt)
  }
  activeSocialAuthorization = active
  return active
}

export const reopenSocialAuthorization = async (untrustedProvider: unknown): Promise<void> => {
  const provider = validateSocialProvider(untrustedProvider)
  const active = activeSocialAuthorization
  if (!active || active.provider !== provider || active.expiresAt <= serverClockNow()) {
    throw new Error('This social login is no longer active. Please start it again.')
  }
  await shell.openExternal(active.url)
}

export const authenticate = async (
  action: 'login' | 'register',
  untrustedCredentials: unknown
): Promise<AuthSession> => {
  const credentials = validateCredentials(untrustedCredentials, action)
  let response: Response

  try {
    response = await fetchWithServerClock(`${API_BASE_URL}/auth/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(credentials),
      signal: AbortSignal.timeout(10_000)
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new Error('The authentication server did not respond in time')
    }

    throw new Error('Could not reach the authentication server')
  }

  const body: unknown = await response.json().catch(() => null)

  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  if (!isAuthResponse(body))
    throw new Error('The authentication server returned an invalid response')

  return acceptAuthResponse(body)
}

const resetRequest = async (path: string, body: Record<string, string>) => {
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/password-reset/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000)
  })
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(payload, response.status))
  return payload
}
export const requestPasswordReset = async (identifier: unknown): Promise<{ accepted: true }> => {
  if (typeof identifier !== 'string' || !identifier.trim() || identifier.length > 254)
    throw new Error('Enter a username or email address')
  const payload = await resetRequest('request', { identifier: identifier.trim() })
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('accepted' in payload) ||
    payload.accepted !== true
  )
    throw new Error('Invalid password reset response')
  return { accepted: true }
}
export const completePasswordReset = async (
  identifier: unknown,
  code: unknown,
  newPassword: unknown
): Promise<{ reset: true }> => {
  if (
    typeof identifier !== 'string' ||
    !identifier.trim() ||
    identifier.length > 254 ||
    typeof code !== 'string' ||
    !/^\d{6}$/.test(code) ||
    typeof newPassword !== 'string' ||
    newPassword.length < 8 ||
    newPassword.length > 128
  )
    throw new Error('Invalid password reset request')
  const payload = await resetRequest('complete', {
    identifier: identifier.trim(),
    code,
    newPassword
  })
  if (!payload || typeof payload !== 'object' || !('reset' in payload) || payload.reset !== true)
    throw new Error('Invalid password reset response')
  return { reset: true }
}

export const authenticateWithSocial = async (
  untrustedProvider: unknown
): Promise<SocialAuthResult> => {
  const provider = validateSocialProvider(untrustedProvider)
  const startResponse = await fetchWithServerClock(`${API_BASE_URL}/auth/social/start`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ provider, client: 'desktop' }),
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)

  if (!startResponse) throw new Error('Could not reach the authentication server')

  const startBody: unknown = await startResponse.json().catch(() => null)
  if (!startResponse.ok) throw new Error(getErrorMessage(startBody, startResponse.status))
  if (!isSocialStartResponse(startBody)) {
    throw new Error('The authentication server returned an invalid social login response')
  }

  const active = activateSocialAuthorization(
    provider,
    startBody.authorizationUrl,
    startBody.expiresAt
  )
  const deadline = active.expiresAt

  try {
    await shell.openExternal(active.url)
    while (serverClockNow() < deadline) {
      await delay(SOCIAL_POLL_INTERVAL_MS)

      const response = await fetchWithServerClock(`${API_BASE_URL}/auth/social/complete`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pollToken: startBody.pollToken }),
        signal: AbortSignal.timeout(10_000)
      }).catch(() => null)

      if (!response) continue

      const body: unknown = await response.json().catch(() => null)
      if (response.status === 202) {
        if (isSocialPasswordRequiredResponse(body)) {
          return {
            kind: 'password_required',
            pollToken: startBody.pollToken,
            provider,
            email: body.email
          }
        }
        if (isSocialEmailRequiredResponse(body)) {
          return { kind: 'email_required', pollToken: startBody.pollToken, provider }
        }
        continue
      }
      if (!response.ok) throw new Error(getErrorMessage(body, response.status))
      if (!isAuthResponse(body)) {
        throw new Error('The authentication server returned an invalid social login result')
      }

      return acceptAuthResponse(body)
    }

    throw new Error('Social login timed out. Please try again.')
  } finally {
    if (activeSocialAuthorization === active) activeSocialAuthorization = null
  }
}

export const completeSocialWithEmail = async (
  untrustedProvider: unknown,
  untrustedPollToken: unknown,
  untrustedEmail: unknown
): Promise<SocialAuthResult> => {
  validateSocialProvider(untrustedProvider)
  if (
    typeof untrustedPollToken !== 'string' ||
    untrustedPollToken.length < 32 ||
    typeof untrustedEmail !== 'string' ||
    untrustedEmail.length > 254 ||
    !EMAIL_PATTERN.test(untrustedEmail.trim())
  ) {
    throw new Error('Enter a valid email address')
  }

  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/social/complete-email`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pollToken: untrustedPollToken, email: untrustedEmail.trim() }),
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)
  if (!response) throw new Error('Could not reach the authentication server')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))

  const deadline = serverClockNow() + SOCIAL_LOGIN_MAX_MS
  while (serverClockNow() < deadline) {
    await delay(SOCIAL_POLL_INTERVAL_MS)
    const pollResponse = await fetchWithServerClock(`${API_BASE_URL}/auth/social/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pollToken: untrustedPollToken }),
      signal: AbortSignal.timeout(10_000)
    }).catch(() => null)
    if (!pollResponse) continue
    const pollBody: unknown = await pollResponse.json().catch(() => null)
    if (pollResponse.status === 202) {
      if (isSocialPasswordRequiredResponse(pollBody)) {
        return {
          kind: 'password_required',
          pollToken: untrustedPollToken,
          provider: validateSocialProvider(untrustedProvider),
          email: pollBody.email
        }
      }
      continue
    }
    if (!pollResponse.ok) throw new Error(getErrorMessage(pollBody, pollResponse.status))
    if (!isAuthResponse(pollBody)) {
      throw new Error('The authentication server returned an invalid social login result')
    }
    return acceptAuthResponse(pollBody)
  }
  throw new Error('Social login timed out. Please try again.')
}

export const completeSocialWithPassword = async (
  untrustedPollToken: unknown,
  untrustedPassword: unknown
): Promise<AuthSession> => {
  if (
    typeof untrustedPollToken !== 'string' ||
    untrustedPollToken.length < 32 ||
    typeof untrustedPassword !== 'string' ||
    untrustedPassword.length < 8 ||
    untrustedPassword.length > 128
  ) {
    throw new Error('Enter your account password')
  }

  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/social/complete-password`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pollToken: untrustedPollToken, password: untrustedPassword }),
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)
  if (!response) throw new Error('Could not reach the authentication server')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  if (!isAuthResponse(body)) {
    throw new Error('The authentication server returned an invalid social login result')
  }
  return acceptAuthResponse(body)
}

export const getSocialConnections = async (): Promise<SocialConnections> => {
  if (!sessionToken) throw new Error('Authentication required')
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/social/connections`, {
    headers: { authorization: `Bearer ${sessionToken}` },
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)
  if (!response) throw new Error('Could not reach the authentication server')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  if (!isSocialConnections(body)) {
    throw new Error('The server returned invalid social connection status')
  }
  return body
}

const discordNotificationRequest = async (
  path: string,
  method: 'GET' | 'PUT' | 'POST',
  enabled?: boolean
): Promise<unknown> => {
  if (!sessionToken) throw new Error('Authentication required')
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/discord/notifications${path}`, {
    method,
    headers: {
      authorization: `Bearer ${sessionToken}`,
      ...(enabled === undefined ? {} : { 'content-type': 'application/json' })
    },
    ...(enabled === undefined ? {} : { body: JSON.stringify({ enabled }) }),
    signal: AbortSignal.timeout(25_000)
  }).catch(() => null)
  if (!response) throw new Error('DISCORD_NETWORK_ERROR')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const code =
      typeof body === 'object' && body !== null && 'error' in body
        ? (body as { error: unknown }).error
        : null
    throw new Error(typeof code === 'string' ? code : 'DISCORD_REQUEST_FAILED')
  }
  return body
}

const isDiscordNotificationStatus = (value: unknown): value is DiscordNotificationStatus =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as DiscordNotificationStatus).linked === 'boolean' &&
  typeof (value as DiscordNotificationStatus).enabled === 'boolean' &&
  typeof (value as DiscordNotificationStatus).available === 'boolean'

export const getDiscordNotifications = async (): Promise<DiscordNotificationStatus> => {
  const body = await discordNotificationRequest('', 'GET')
  if (!isDiscordNotificationStatus(body)) throw new Error('DISCORD_INVALID_RESPONSE')
  return body
}

export const setDiscordNotifications = async (
  enabled: unknown
): Promise<DiscordNotificationStatus> => {
  if (typeof enabled !== 'boolean') throw new Error('DISCORD_INVALID_PREFERENCE')
  const body = await discordNotificationRequest('', 'PUT', enabled)
  if (!isDiscordNotificationStatus(body)) throw new Error('DISCORD_INVALID_RESPONSE')
  return body
}

export const testDiscordNotifications = async (): Promise<{ sent: true }> => {
  const body = await discordNotificationRequest('/test', 'POST')
  if (typeof body !== 'object' || body === null || (body as { sent?: unknown }).sent !== true)
    throw new Error('DISCORD_INVALID_RESPONSE')
  return { sent: true }
}

export const getReferralStatus = async (): Promise<ReferralStatus> => {
  if (!sessionToken) throw new Error('Authentication required')
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/referral`, {
    headers: { authorization: `Bearer ${sessionToken}` },
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)
  if (!response) throw new Error('Could not reach the authentication server')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  if (
    typeof body !== 'object' ||
    body === null ||
    typeof (body as Record<string, unknown>).code !== 'string' ||
    !/^R-[A-F0-9]{12}$/.test((body as ReferralStatus).code) ||
    typeof (body as Record<string, unknown>).claimed !== 'boolean'
  ) {
    throw new Error('The server returned an invalid referral status')
  }
  return body as ReferralStatus
}

export const claimReferralCode = async (untrustedCode: unknown): Promise<{ claimed: true }> => {
  if (
    typeof untrustedCode !== 'string' ||
    !/^R-[A-F0-9]{12}$/.test(untrustedCode.trim().toUpperCase())
  ) {
    throw new Error('Enter a valid referral code')
  }
  if (!sessionToken) throw new Error('Authentication required')
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/referral/claim`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${sessionToken}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ code: untrustedCode.trim().toUpperCase() }),
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)
  if (!response) throw new Error('Could not reach the authentication server')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  if (
    typeof body !== 'object' ||
    body === null ||
    (body as Record<string, unknown>).claimed !== true
  ) {
    throw new Error('The server returned an invalid referral result')
  }
  return { claimed: true }
}

export const connectSocial = async (untrustedProvider: unknown): Promise<SocialConnections> => {
  const provider = validateSocialProvider(untrustedProvider)
  if (!sessionToken) throw new Error('Authentication required')

  const startResponse = await fetchWithServerClock(`${API_BASE_URL}/auth/social/link/start`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${sessionToken}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ provider, client: 'desktop' }),
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)
  if (!startResponse) throw new Error('Could not reach the authentication server')

  const startBody: unknown = await startResponse.json().catch(() => null)
  if (!startResponse.ok) throw new Error(getErrorMessage(startBody, startResponse.status))
  if (!isSocialStartResponse(startBody)) {
    throw new Error('The authentication server returned an invalid social connection response')
  }

  const active = activateSocialAuthorization(
    provider,
    startBody.authorizationUrl,
    startBody.expiresAt
  )
  const deadline = active.expiresAt

  try {
    await shell.openExternal(active.url)
    while (serverClockNow() < deadline) {
      await delay(SOCIAL_POLL_INTERVAL_MS)
      const response = await fetchWithServerClock(`${API_BASE_URL}/auth/social/link/complete`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${sessionToken}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ pollToken: startBody.pollToken }),
        signal: AbortSignal.timeout(10_000)
      }).catch(() => null)

      if (!response) continue
      const body: unknown = await response.json().catch(() => null)
      if (response.status === 202) continue
      if (!response.ok) throw new Error(getErrorMessage(body, response.status))
      if (!isSocialConnections(body)) {
        throw new Error('The server returned invalid social connection status')
      }
      return body
    }

    throw new Error('Connecting the social account timed out. Please try again.')
  } finally {
    if (activeSocialAuthorization === active) activeSocialAuthorization = null
  }
}

export const checkUsername = async (untrustedUsername: unknown): Promise<UsernameAvailability> => {
  const username = validateUsername(untrustedUsername)
  if (!sessionToken) throw new Error('Authentication required')
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/username/check`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${sessionToken}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ username }),
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)
  if (!response) throw new Error('Could not reach the authentication server')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  if (
    typeof body !== 'object' ||
    body === null ||
    typeof (body as { available?: unknown }).available !== 'boolean'
  ) {
    throw new Error('The server returned an invalid username availability response')
  }
  return body as UsernameAvailability
}

export const changeUsername = async (untrustedUsername: unknown): Promise<UsernameChangeResult> => {
  const username = validateUsername(untrustedUsername)
  if (!sessionToken) throw new Error('Authentication required')
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/username`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${sessionToken}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ username }),
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)
  if (!response) throw new Error('Could not reach the authentication server')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  if (
    typeof body !== 'object' ||
    body === null ||
    typeof (body as Record<string, unknown>).username !== 'string' ||
    !isUsernameStatus(body)
  ) {
    throw new Error('The server returned an invalid username change response')
  }
  sessionUsername = (body as UsernameChangeResult).username
  return body as UsernameChangeResult
}

export const changeFlagCountryCode = async (
  untrustedFlagCountryCode: unknown
): Promise<FlagChangeResult> => {
  if (
    untrustedFlagCountryCode !== null &&
    (typeof untrustedFlagCountryCode !== 'string' ||
      !/^[A-Za-z]{2}$/.test(untrustedFlagCountryCode))
  ) {
    throw new Error('Invalid flag country code')
  }
  if (!sessionToken) throw new Error('Authentication required')
  const flagCountryCode =
    typeof untrustedFlagCountryCode === 'string' ? untrustedFlagCountryCode.toUpperCase() : null
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/flag`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${sessionToken}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ flagCountryCode }),
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)
  if (!response) throw new Error('Could not reach the authentication server')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  if (
    typeof body !== 'object' ||
    body === null ||
    !('flagCountryCode' in body) ||
    ((body as Record<string, unknown>).flagCountryCode !== null &&
      (typeof (body as Record<string, unknown>).flagCountryCode !== 'string' ||
        !/^[A-Z]{2}$/.test((body as Record<string, unknown>).flagCountryCode as string)))
  ) {
    throw new Error('The server returned an invalid flag response')
  }
  return body as FlagChangeResult
}

const isChatTranslationLanguage = (value: unknown): value is ChatTranslationLanguage =>
  value === null ||
  value === 'off' ||
  (typeof value === 'string' && value.length <= 35 && /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/.test(value))

const validateChatTranslationPreference = (body: unknown): ChatTranslationPreference => {
  if (!body || typeof body !== 'object' || !('language' in body)) {
    throw new Error('The server returned an invalid chat translation preference')
  }
  const language = (body as Record<string, unknown>).language
  if (!isChatTranslationLanguage(language)) {
    throw new Error('The server returned an invalid chat translation language')
  }
  return { language }
}

export const classicMode = async (enabled: unknown): Promise<boolean> => {
  if (enabled !== undefined && typeof enabled !== 'boolean') throw new Error('Invalid preference')
  if (!sessionToken) throw new Error('Authentication required')
  const token = sessionToken
  const { resolveServiceApiUrl } = await import('./matchmaking-regions')
  const origin = await resolveServiceApiUrl()
  if (token !== sessionToken) throw new Error('Session changed')
  const response = await fetchWithServerClock(origin + '/auth/classic-mode', {
    method: enabled === undefined ? 'GET' : 'POST',
    headers: { authorization: 'Bearer ' + sessionToken, 'content-type': 'application/json' },
    body: enabled === undefined ? undefined : JSON.stringify({ enabled }),
    signal: AbortSignal.timeout(10_000)
  })
  const body: unknown = await response.json()
  if (!response.ok || !body || typeof body !== 'object' || !('enabled' in body) ||
      typeof body.enabled !== 'boolean') throw new Error('Invalid Classic Mode response')
  return body.enabled
}

export const getChatTranslation = async (): Promise<ChatTranslationPreference> => {
  if (!sessionToken) throw new Error('Authentication required')
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/chat-translation`, {
    headers: { authorization: `Bearer ${sessionToken}` },
    signal: AbortSignal.timeout(10_000)
  })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  return validateChatTranslationPreference(body)
}

export const setChatTranslation = async (language: unknown): Promise<ChatTranslationPreference> => {
  if (!isChatTranslationLanguage(language)) {
    throw new Error('Invalid chat translation language')
  }
  if (!sessionToken) throw new Error('Authentication required')
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/chat-translation`, {
    method: 'POST',
    headers: { authorization: `Bearer ${sessionToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ language: language as ChatTranslationLanguage }),
    signal: AbortSignal.timeout(10_000)
  })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  return validateChatTranslationPreference(body)
}

export const changePassword = async (
  untrustedCredentials: unknown
): Promise<PasswordChangeResult> => {
  const credentials = validatePasswordChange(untrustedCredentials)
  if (!sessionToken) throw new Error('Authentication required')
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/password`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${sessionToken}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify(credentials),
    signal: AbortSignal.timeout(10_000)
  }).catch(() => null)
  if (!response) throw new Error('Could not reach the authentication server')
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(getErrorMessage(body, response.status))
  if (
    typeof body !== 'object' ||
    body === null ||
    (body as Record<string, unknown>).hasPassword !== true
  ) {
    throw new Error('The server returned an invalid password change response')
  }
  return { hasPassword: true }
}

export const restoreSession = async (): Promise<AuthSession | null> => {
  const token = await readStoredSessionToken()
  if (!token) return null
  const response = await fetchWithServerClock(`${API_BASE_URL}/auth/session`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(5_000)
  }).catch(() => null)
  if (!response) return null
  if (!response.ok) {
    if (response.status !== 401) return null
    clearSessionToken()
    return null
  }
  const body: unknown = await response.json().catch(() => null)
  if (typeof body !== 'object' || body === null) return null
  if (!isAuthResponse({ ...(body as Record<string, unknown>), token })) return null
  const authBody = { ...(body as Omit<BackendAuthResponse, 'token'>), token }
  sessionToken = token
  sessionUsername = authBody.player.username
  sessionPlayerId = authBody.player.id
  await (await import('./game/game-settings')).getGameSettings().catch(() => {
    console.warn('[Crosshair] account preferences could not be restored during session restore')
  })
  if (sessionToken !== token) return null
  await linkDownloadPartner(token, authBody.player.id)
  const usernameStatus = await fetchUsernameStatus(token).catch(() => null)
  if (!usernameStatus) return null
  return {
    expiresAt: authBody.expiresAt,
    player: { ...authBody.player, ...usernameStatus }
  }
}
