import { readCustomScoreboard } from './browser-scoreboard'
import { getPttKeys } from './browser-ptt-keys'
import type { CompatibilityPreview } from '../shared/diagnostic-logs'
import { usePartnerGamePreferenceStore } from '../renderer/src/features/settings/partner-game-preference.store'
import {
  AppLinkBudget,
  forgetHelper,
  recallHelper,
  rememberHelper,
  sessionFingerprint
} from './helper-bridge-memory'
import { createHelperUpdateToast } from '../renderer/src/features/matchmaking/helper-update-toast'
import { useHelperLaunchBlockedStore } from '../renderer/src/features/matchmaking/helper-launch-blocked.store'
import type {
  NativeHelperReadiness,
  NativeHelperSettings,
  NativeHelperSettingsRequest
} from '../shared/native-helper-settings'
import type { DeviceStatus } from '../shared/anti-cheat'
import { parseGameDisplayPreferences } from '../shared/game-display'
import { parseNativeCrosshairConfig } from '../shared/crosshair'
import { parsePlayerPingKey } from '../shared/player-ping'
import type {
  NativeHelperPresence,
  NativeHelperPresenceStatus
} from '../shared/native-helper-presence'
import type { DiscordPartyJoinResult } from '../shared/party'
import type { SkinAssetSyncProgress, NextClientInstallProgress } from '../shared/game-settings'
import { currentApiOrigin, requestJson, getWebSessionToken } from './browser-session'
import {
  isMacWebPlay,
  MAC_WEB_PLAY_VERSION,
  MAC_STANDALONE_HELPER_VERSION,
  WEB_HELPER_PROTOCOL,
  WEB_NATIVE_HELPER_PROTOCOL,
  parseWebHelperCheckLink,
  webHelperCheckUrl,
  webHelperLaunchUrl
} from '../shared/web-helper-link'

import { LocalBridge } from './local-bridge'
import { withinHelperSupportWindow } from './helper-support-window'
import { NativeReadinessRequests } from './native-readiness-requests'
import { replayFileKey } from '../shared/replay-viewer'

const localBridge = new LocalBridge()
// Only reuse the bridge established by this page's verified Rust handoff.
// Renew server evidence well inside the backend's 12-hour window.
let verifiedHelper: { session: string; version: string; until: number } | null = null

function authorizeHelper(session: string, version: string): void {
  localBridge.authorize()
  const verified = { session, version, until: Date.now() + 6 * 60 * 60_000 }
  verifiedHelper = verified
  const channel = localChannel
  if (!channel) return
  // Kept for a reload of this tab, so it need not spend an app link on a new check.
  void sessionFingerprint(session)
    .then((fingerprint) => {
      if (verifiedHelper === verified && localChannel === channel)
        rememberHelper(tabStore(), { fingerprint, version, until: verified.until, channel })
    })
    .catch(() => undefined)
}

/**
 * A reloaded page picks up the helper connection its tab verified before the reload,
 * when the same account is signed in and the helper still answers on it.
 */
async function resumeVerifiedHelper(): Promise<void> {
  const session = getWebSessionToken()
  if (!session || verifiedHelper || localBridge.isAuthorized()) return
  const remembered = recallHelper(tabStore(), window.location.origin, Date.now())
  if (!remembered) return
  const channel = settingsChannel()
  if (channel.port !== remembered.channel.port || channel.token !== remembered.channel.token) return
  let resumed = false
  try {
    resumed =
      (await sessionFingerprint(session)) === remembered.fingerprint &&
      (await localBridge.resume(channel))
  } catch {
    resumed = false
  }
  if (!resumed) {
    forgetHelper(tabStore())
    return
  }
  if (getWebSessionToken() !== session || verifiedHelper || localChannel !== channel) return
  verifiedHelper = { session, version: remembered.version, until: remembered.until }
  console.info('[HelperLaunch] reused the helper connection from before the reload')
}

/** This tab's storage; reading it throws where the browser blocks site data. */
function tabStore(): Storage | null {
  try {
    return window.sessionStorage ?? null
  } catch {
    return null
  }
}

// Browsers open one app link without a click. Any later click or key press allows another.
const appLinks = new AppLinkBudget()
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  const noteInput = (): void => appLinks.noteInput(Date.now())
  window.addEventListener('pointerdown', noteInput, { capture: true, passive: true })
  window.addEventListener('keydown', noteInput, { capture: true, passive: true })
}

export type LocalLauncher = 'electron' | 'rust'
export type LocalLauncherCheck = LocalLauncher | 'outdated-electron' | 'outdated-rust' | null
let localChannel: { port: number; token: string; origin: string } | null = null
let readiness: { token: string; until: number; value: NativeHelperReadiness } | null = null
const readinessListeners = new Set<() => void>()
export function isNativeCompetitiveReady(): boolean {
  return Boolean(
    readiness &&
    readiness.token === getWebSessionToken() &&
    readiness.until > Date.now() &&
    readiness.value.competitiveReady
  )
}
export function isNativeGameReady(game: 'cs13' | 'cs16'): boolean {
  return isNativeCompetitiveReady() && (readiness?.value.games?.[game] ?? true)
}
export function onNativeReadiness(listener: () => void): () => void {
  readinessListeners.add(listener)
  return () => {
    readinessListeners.delete(listener)
  }
}
const readinessRequests = new NativeReadinessRequests()
export function nativeHelperReadiness(force = false): Promise<NativeHelperReadiness> {
  const token = getWebSessionToken()
  if (!token) return Promise.reject(new Error('Authentication required'))
  return readinessRequests.run(token, () => checkNativeHelperReadiness(force))
}
async function checkNativeHelperReadiness(force: boolean): Promise<NativeHelperReadiness> {
  const token = getWebSessionToken()
  if (!token) throw new Error('Authentication required')
  if (!force && readiness?.token === token && readiness.until > Date.now()) return readiness.value
  const deadline = Date.now() + 5000
  for (;;) {
    try {
      await localRequest({ action: 'get' })
      break
    } catch {
      if (Date.now() >= deadline) throw new Error('Native helper bridge unavailable')
      await sleep(100)
    }
  }
  let response: unknown
  try {
    response = await localRequest({ action: 'runtimeCheck', token, apiOrigin: currentApiOrigin() })
  } catch (error) {
    if (
      (error as { code?: string }).code === 'busy' &&
      readiness?.token === token &&
      getWebSessionToken() === token &&
      readiness.until > Date.now()
    )
      return readiness.value
    throw error
  }
  const value = response as NativeHelperReadiness & { protocol: number }
  if (
    value.protocol !== 1 ||
    typeof value.competitiveReady !== 'boolean' ||
    typeof value.device?.banned !== 'boolean' ||
    (value.games !== undefined &&
      (!value.games ||
        typeof value.games.cs13 !== 'boolean' ||
        typeof value.games.cs16 !== 'boolean')) ||
    getWebSessionToken() !== token
  )
    throw new Error('Invalid helper readiness')
  if (
    value.device.banned &&
    (typeof value.device.permanent !== 'boolean' ||
      !Number.isInteger(value.device.offenseCount) ||
      value.device.offenseCount < 1 ||
      !(value.device.expiresAt === null || typeof value.device.expiresAt === 'string') ||
      ![value.device.displayUntil, value.device.reason, value.device.appealEmail].every(
        (v) => typeof v === 'string' && v.length <= 2000
      ))
  )
    throw new Error('Invalid native device status')
  const changed =
    isNativeCompetitiveReady() !== value.competitiveReady ||
    JSON.stringify(readiness?.value.games) !== JSON.stringify(value.games)
  readiness = { token, until: Date.now() + 90_000, value }
  if (changed) for (const listener of readinessListeners) listener()
  return value
}
export function nativeDeviceStatus(): DeviceStatus {
  return readiness?.token === getWebSessionToken() ? readiness.value.device : { banned: false }
}
export async function logoutNativeHelper(accountId: string | null): Promise<void> {
  const { useNativeVoiceStore } = await import('../renderer/src/features/voice/native-voice.store')
  useNativeVoiceStore.setState({ requestedPartnerId: null })
  verifiedHelper = null
  forgetHelper(tabStore())
  readiness = null
  for (const listener of readinessListeners) listener()
  if (localChannel && accountId)
    await localRequest({ action: 'logout', accountId }).catch(() => undefined)
}
/** Prefer verified helper capture; ordinary web players retain browser voice. */
export async function captureWebMicrophone(): Promise<{ stream: MediaStream; close: () => void }> {
  if (!localChannel || !localBridge.isAuthorized()) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: false
    })
    return {
      stream,
      close: () => {
        for (const track of stream.getTracks()) track.stop()
      }
    }
  }
  try {
    return await captureNativeMicrophone()
  } catch (cause) {
    throw new Error('Native microphone unavailable', { cause })
  }
}

async function captureNativeMicrophone(): Promise<{
  stream: MediaStream
  close: () => void
}> {
  const value = (await localRequest({
    action: 'microphone',
    apiOrigin: window.location.origin
  })) as {
    ok?: unknown
    port?: unknown
    capability?: unknown
  }
  if (
    value.ok !== true ||
    !Number.isInteger(value.port) ||
    Number(value.port) < 1024 ||
    Number(value.port) > 65535 ||
    typeof value.capability !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.capability)
  )
    throw new Error('Invalid native microphone bridge')
  const peer = new RTCPeerConnection({ iceServers: [] })
  const stream = new MediaStream()
  const close = (): void => {
    void localBridge
      .request(`http://127.0.0.1:${value.port}/close`, {
        method: 'POST',
        headers: { authorization: `Bearer ${value.capability}` },
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(3000)
      })
      .catch(() => undefined)
    peer.close()
    for (const track of stream.getTracks()) track.stop()
  }
  try {
    peer.addTransceiver('audio', { direction: 'recvonly' })
    const trackReady = new Promise<void>((resolve) => {
      peer.ontrack = (event) => {
        stream.addTrack(event.track)
        resolve()
      }
    })
    await peer.setLocalDescription(await peer.createOffer())
    if (peer.iceGatheringState !== 'complete')
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Native microphone ICE timeout')), 10_000)
        peer.onicegatheringstatechange = () => {
          if (peer.iceGatheringState === 'complete') {
            clearTimeout(timeout)
            resolve()
          }
        }
      })
    const response = await localBridge.request(`http://127.0.0.1:${value.port}/offer`, {
      method: 'POST',
      headers: { authorization: `Bearer ${value.capability}`, 'content-type': 'application/json' },
      body: JSON.stringify(peer.localDescription),
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(20_000)
    })
    if (!response.ok) throw new Error('Native microphone unavailable')
    const answer = (await response.json()) as RTCSessionDescriptionInit
    if (answer.type !== 'answer' || typeof answer.sdp !== 'string' || answer.sdp.length > 16384)
      throw new Error('Invalid native microphone answer')
    await peer.setRemoteDescription(answer)
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Native microphone connection timeout')),
        15_000
      )
      const check = (): void => {
        if (peer.connectionState === 'connected') {
          clearTimeout(timeout)
          resolve()
        }
        if (peer.connectionState === 'failed' || peer.connectionState === 'closed') {
          clearTimeout(timeout)
          reject(new Error('Native microphone disconnected'))
        }
      }
      peer.onconnectionstatechange = check
      check()
    })
    await trackReady
    return { stream, close }
  } catch (error) {
    close()
    throw error
  }
}

export async function nativeDiagnosticLogs(matchId?: string): Promise<string> {
  if (!localChannel) return '[Native helper diagnostics] Helper is not connected.'
  const token = getWebSessionToken()
  if (!token) throw new Error('Authentication required')
  const value = (await localRequest({
    action: 'diagnostics',
    apiOrigin: currentApiOrigin(),
    token,
    matchId
  })) as {
    ok?: unknown
    logs?: unknown
  }
  if (value.ok !== true || typeof value.logs !== 'string' || value.logs.length > 180_000)
    throw new Error('Invalid native helper diagnostics')
  return value.logs
}

export async function nativeCompatibilityPreview(
  game: 'cs16' | 'cs13' = 'cs16'
): Promise<CompatibilityPreview> {
  const token = getWebSessionToken()
  if (!token) throw new Error('COMPATIBILITY_AUTH_REQUIRED')
  const value = (await localRequest({
    action: 'compatibilityPrepare',
    apiOrigin: currentApiOrigin(),
    token,
    game
  })) as CompatibilityPreview
  if (
    !value ||
    typeof value.id !== 'string' ||
    !/^[a-f0-9-]{36}$/i.test(value.id) ||
    !Array.isArray(value.files) ||
    value.files.length < 1 ||
    value.files.length > 7 ||
    !Number.isSafeInteger(value.totalBytes) ||
    value.totalBytes > 64 * 1024 * 1024 ||
    value.files.some(
      (file) =>
        typeof file.path !== 'string' ||
        file.path.length > 64 ||
        !/^[a-f0-9]{64}$/.test(file.sha256) ||
        !Number.isSafeInteger(file.size) ||
        file.size < 64 ||
        file.size > 16 * 1024 * 1024
    ) ||
    value.files.reduce((sum, file) => sum + file.size, 0) !== value.totalBytes ||
    getWebSessionToken() !== token
  )
    throw new Error('COMPATIBILITY_PREVIEW_INVALID')
  return value
}

export async function nativeCompatibilityUpload(
  reportId: string,
  previewId: string
): Promise<void> {
  const token = getWebSessionToken()
  if (!token) throw new Error('COMPATIBILITY_AUTH_REQUIRED')
  try {
    const result = (await localRequest({
      action: 'compatibilityUpload',
      apiOrigin: currentApiOrigin(),
      token,
      reportId,
      previewId
    })) as { ok?: boolean }
    if (result?.ok !== true || getWebSessionToken() !== token) throw new Error('upload failed')
  } catch {
    throw new Error('COMPATIBILITY_UPLOAD_FAILED')
  }
}

/** The existing voice dock receives native key transitions while the game has focus. */
export function startNativeVoice(
  listener: (matchId: string, active: boolean, channel: 'team' | 'party') => void
): () => void {
  const controller = new AbortController(),
    token = getWebSessionToken()
  let previous: { matchId: string; team: boolean; party: boolean } | null = null
  const clear = (): void => {
    if (previous) {
      listener(previous.matchId, false, 'team')
      listener(previous.matchId, false, 'party')
      previous = null
    }
  }
  void (async () => {
    while (!controller.signal.aborted && token && token === getWebSessionToken()) {
      try {
        const c = settingsChannel()
        const response = await localBridge.request(`http://127.0.0.1:${c.port}/settings`, {
          method: 'POST',
          headers: { authorization: `Bearer ${c.token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'voiceStream' }),
          credentials: 'omit',
          redirect: 'error',
          signal: controller.signal
        })
        if (!response.ok || !response.body) throw new Error('Native voice unavailable')
        const reader = response.body.getReader(),
          decoder = new TextDecoder()
        let pending = ''
        try {
          for (;;) {
            const chunk = await reader.read()
            if (chunk.done) break
            pending += decoder.decode(chunk.value, { stream: true })
            if (pending.length > 8192) throw new Error('Invalid native voice stream')
            let end: number
            while ((end = pending.indexOf('\n\n')) >= 0) {
              const line = pending.slice(0, end)
              pending = pending.slice(end + 2)
              if (token !== getWebSessionToken()) return
              if (!line.startsWith('data: ')) continue
              const v = JSON.parse(line.slice(6)) as {
                matchId: string
                team: boolean
                party: boolean
              }
              if (
                !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v.matchId) ||
                typeof v.team !== 'boolean' ||
                typeof v.party !== 'boolean'
              )
                continue
              if (previous?.matchId !== v.matchId) clear()
              if (previous?.team !== v.team) listener(v.matchId, v.team, 'team')
              if (previous?.party !== v.party) listener(v.matchId, v.party, 'party')
              previous = v
            }
          }
        } finally {
          await reader.cancel().catch(() => undefined)
        }
      } catch {
        /* Always release talk on a disconnected or stale native feed. */
      } finally {
        clear()
      }
      if (!controller.signal.aborted) await sleep(1000)
    }
  })()
  return () => {
    controller.abort()
    clear()
  }
}
let nextClientInstallRun = 0
export async function nativeNextClient(install: boolean): Promise<string | null> {
  if (install) {
    const run = ++nextClientInstallRun
    await localRequest({ action: 'nextClient', apiOrigin: currentApiOrigin(), install: true })
    const deadline = Date.now() + 15 * 60_000
    for (;;) {
      const state = (await localRequest({ action: 'nextClientStatus' })) as {
        status: string
        progress?: NextClientInstallProgress
        folder?: unknown
      }
      if (run !== nextClientInstallRun) throw new Error('NextClient installation cancelled')
      if (state.status === 'ready') {
        if (state.folder == null) return null
        if (typeof state.folder !== 'string' || !state.folder || state.folder.length > 4096)
          throw new Error('Invalid NextClient response')
        return state.folder
      }
      if (state.status === 'error' || Date.now() >= deadline)
        throw new Error('NextClient setup failed')
      if (
        state.progress &&
        ['checking_source', 'downloading', 'extracting', 'launching'].includes(
          state.progress.phase
        ) &&
        Number.isFinite(state.progress.downloadedBytes) &&
        state.progress.downloadedBytes >= 0
      )
        for (const listener of installerListeners) listener(state.progress)
      await sleep(500)
    }
  }
  const value = (await localRequest({
    action: 'nextClient',
    apiOrigin: currentApiOrigin(),
    install
  })) as { ok: boolean; folder?: unknown }
  if (
    value.ok !== true ||
    (value.folder != null && (typeof value.folder !== 'string' || value.folder.length > 4096))
  )
    throw new Error('Invalid NextClient response')
  return typeof value.folder === 'string' ? value.folder : null
}
const installerListeners = new Set<(value: NextClientInstallProgress) => void>()
export function onNativeInstallerProgress(
  listener: (value: NextClientInstallProgress) => void
): () => void {
  installerListeners.add(listener)
  return () => {
    installerListeners.delete(listener)
  }
}
/** Windows web helper: open the Counter-Strike 1.3 menu fix profile for editing, or reset it. */
export async function menuFix(reset: boolean): Promise<void> {
  await localRequest({ action: 'menuFix', reset })
}
export async function cancelNativeInstaller(): Promise<void> {
  nextClientInstallRun += 1
  await localRequest({ action: 'nextClientCancel' })
}
const discordJoinListeners = new Set<(result: DiscordPartyJoinResult) => void>()
const assetSyncListeners = new Set<(progress: SkinAssetSyncProgress) => void>()
export function onNativeAssetSync(listener: (progress: SkinAssetSyncProgress) => void): () => void {
  assetSyncListeners.add(listener)
  return () => {
    assetSyncListeners.delete(listener)
  }
}
function parseProgress(value: unknown): SkinAssetSyncProgress {
  if (!value || typeof value !== 'object') throw new Error('Invalid native asset progress')
  const p = value as SkinAssetSyncProgress
  if (
    !['idle', 'syncing', 'ready', 'error'].includes(p.status) ||
    (p.matchId !== undefined && (typeof p.matchId !== 'string' || !/^[a-f0-9-]{36}$/i.test(p.matchId))) ||
    (p.downloaded !== undefined && typeof p.downloaded !== 'boolean') ||
    !Number.isInteger(p.completedFiles) ||
    !Number.isInteger(p.totalFiles) ||
    p.completedFiles < 0 ||
    p.totalFiles < 0 ||
    p.completedFiles > p.totalFiles ||
    p.totalFiles > 20000 ||
    (p.errorCode !== undefined &&
      (typeof p.errorCode !== 'string' || !/^ASSET_[A-Z_]{1,48}$/.test(p.errorCode))) ||
    (!p.matchId && p.currentFile !== undefined &&
      (typeof p.currentFile !== 'string' ||
        p.currentFile.length > 256 ||
        p.currentFile.includes('..') ||
        !/^(?:models|sound|sprites|media)\/16competitive\/[a-zA-Z0-9_/.-]+$/.test(p.currentFile)))
  )
    throw new Error('Invalid native asset progress')
  // Match resources also include maps outside the catalog namespace.
  return p.matchId ? { ...p, currentFile: undefined } : p
}
export async function nativeAssetStatus(): Promise<SkinAssetSyncProgress> {
  return parseProgress(await localRequest({ action: 'assetStatus' }))
}
let activeSync: { token: string; game?: string; task: Promise<void> } | undefined

export async function syncNativeAssets(
  mode: 'download' | 'repair' = 'download',
  game = usePartnerGamePreferenceStore.getState().game ?? undefined
): Promise<void> {
  const token = getWebSessionToken()
  if (!token) throw new Error('Authentication required')
  while (activeSync) {
    if (activeSync.token === token && activeSync.game === game && mode === 'download')
      return activeSync.task
    await activeSync.task.catch(() => undefined)
    if (getWebSessionToken() !== token) throw new Error('SESSION_CHANGED')
  }
  const task = runNativeSync(mode, game)
  activeSync = { token, game, task }
  try {
    await task
  } finally {
    activeSync = undefined
  }
}

async function runNativeSync(
  mode: 'download' | 'repair' = 'download',
  game = usePartnerGamePreferenceStore.getState().game ?? undefined
): Promise<void> {
  const token = getWebSessionToken()
  if (!token) throw new Error('Authentication required')
  let progress = parseProgress(
    await localRequest({
      action: 'assetSync',
      apiOrigin: currentApiOrigin(),
      token,
      repair: mode === 'repair',
      game
    })
  )
  const deadline = Date.now() + 60 * 60 * 1000
  while (true) {
    for (const listener of assetSyncListeners) listener(progress)
    if (getWebSessionToken() !== token) throw new Error('SESSION_CHANGED')
    if (progress.matchId) throw new Error('A match interrupted the file check')
    if (progress.status === 'ready') return
    if (progress.status === 'idle') throw new Error('Asset download interrupted')
    if (progress.status === 'error' || Date.now() >= deadline) {
      console.warn('[NativeAssets] Asset synchronization failed', {
        errorCode: progress.errorCode ?? 'ASSET_SYNC_FAILED',
        completedFiles: progress.completedFiles,
        totalFiles: progress.totalFiles,
        currentFile: progress.currentFile
      })
      throw Object.assign(new Error('Could not download skin assets.'), {
        code: progress.errorCode ?? 'ASSET_SYNC_FAILED'
      })
    }
    await sleep(1000)
    progress = await nativeAssetStatus()
  }
}
export function onNativeDiscordJoin(
  listener: (result: DiscordPartyJoinResult) => void
): () => void {
  discordJoinListeners.add(listener)
  return () => {
    discordJoinListeners.delete(listener)
  }
}
function settingsChannel(): { port: number; token: string; origin: string } {
  // A reload keeps the channel its tab's helper already listens on.
  if (!localChannel)
    localChannel = recallHelper(tabStore(), window.location.origin, Date.now())?.channel ?? {
      port: 49152 + (crypto.getRandomValues(new Uint16Array(1))[0] % 16384),
      token: [...crypto.getRandomValues(new Uint8Array(32))]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join(''),
      origin: window.location.origin
    }
  return localChannel
}
const PREFERENCE_KEY = '16competitive.web.opted-in-launcher'
const PREFERENCE_VERSION_KEY = '16competitive.web.local-launcher-version'
const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms))

const MAC_HANDLER_KEY = '16competitive.web.mac-handler'
export function usesStandaloneMacHelper(): boolean {
  return isMacWebPlay() && localStorage.getItem(MAC_HANDLER_KEY) === 'standalone'
}

function expectedVersion(target: LocalLauncher, standalone = usesStandaloneMacHelper()): string {
  if (target === 'electron' && standalone) return MAC_STANDALONE_HELPER_VERSION
  if (target === 'rust') return __SIXTEEN_COMPETITIVE_HELPER_FINGERPRINT__
  return isMacWebPlay() ? MAC_WEB_PLAY_VERSION : __SIXTEEN_COMPETITIVE_VERSION__
}

export function cachedLocalLauncherStatus(): LocalLauncherCheck {
  const value = localStorage.getItem(PREFERENCE_KEY)
  if (value !== 'electron' && value !== 'rust') return null
  const version = localStorage.getItem(PREFERENCE_VERSION_KEY)
  return version === expectedVersion(value) ||
    ((value === 'rust' || usesStandaloneMacHelper()) && withinHelperSupportWindow(version))
    ? value
    : `outdated-${value}`
}

export function preferredLocalLauncher(): LocalLauncher | null {
  const status = cachedLocalLauncherStatus()
  if (isMacWebPlay()) return status === 'electron' ? status : null
  return status === 'rust' ? status : null
}

export async function nativeProbeNodes(
  nodes: { id: string; publicApiUrl: string; latencyProbe?: { port: number } }[]
): Promise<Map<string, number | null>> {
  const result = await localRequest({
    action: 'probeNodes',
    nodes: nodes.map((node) => ({
      id: node.id,
      apiOrigin: new URL(node.publicApiUrl).origin,
      port: node.latencyProbe?.port ?? 0
    }))
  })
  if (!Array.isArray(result) || result.length !== nodes.length) {
    throw new Error('Invalid native latency response')
  }
  const latency = new Map<string, number | null>()
  for (const item of result) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.id !== 'string' ||
      !nodes.some((node) => node.id === item.id) ||
      latency.has(item.id) ||
      !(
        item.latencyMs === null ||
        (Number.isInteger(item.latencyMs) && item.latencyMs >= 0 && item.latencyMs <= 5000)
      )
    )
      throw new Error('Invalid native latency response')
    latency.set(item.id, item.latencyMs)
  }
  return latency
}

const createChallenge = async (
  baseUrl = currentApiOrigin()
): Promise<{ token: string; expiresAt: string }> => {
  const result = await requestJson<{ token: string; expiresAt: string }>('/auth/web-handoff', {
    baseUrl,
    authenticated: true,
    init: { method: 'POST' },
    timeoutMs: 10_000
  })
  if (typeof result.token !== 'string' || !/^[A-Za-z0-9_-]{32,128}$/.test(result.token))
    throw new Error('Invalid local launcher challenge')
  if (!Number.isFinite(Date.parse(result.expiresAt))) throw new Error('Invalid challenge expiry')
  return result
}

const challenge = async (apiOrigin = currentApiOrigin()): Promise<string> =>
  (await createChallenge(apiOrigin)).token

async function rustCompatibilityVersion(fingerprint?: string): Promise<string | null> {
  if (fingerprint === expectedVersion('rust')) return fingerprint
  // Use the original settings protocol. Older helpers predate partnerSettings.
  // Only the per-handoff loopback credential is needed to read the version.
  const channel = settingsChannel()
  const response = await fetch(`http://127.0.0.1:${channel.port}/settings`, {
    method: 'POST',
    headers: { authorization: `Bearer ${channel.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'get' }),
    signal: AbortSignal.timeout(3000),
    credentials: 'omit',
    redirect: 'error'
  })
  if (!response.ok) throw new Error('Native helper settings unavailable')
  const settings: unknown = await response.json()
  const version = settings && typeof settings === 'object' && 'helperVersion' in settings
    ? settings.helperVersion : null
  return withinHelperSupportWindow(version) ? version : null
}

async function probe(
  protocol: string,
  target: LocalLauncher,
  standalone = false
): Promise<'ready' | 'outdated' | 'unavailable'> {
  const apiOrigin = currentApiOrigin()
  const session = getWebSessionToken()
  if (!session) return 'unavailable'
  const handoff = await challenge(apiOrigin)
  if (getWebSessionToken() !== session) return 'unavailable'
  appLinks.open(Date.now())
  window.location.href = webHelperCheckUrl(
    { apiOrigin, handoff, ...(target === 'rust' ? { localSettings: settingsChannel() } : {}) },
    import.meta.env.DEV,
    protocol
  )
  const checkStarted = Date.now()
  const update = createHelperUpdateToast()
  const deadline = checkStarted + (target === 'rust' || isMacWebPlay() ? 115_000 : 12_000)
  while (Date.now() < deadline) {
    await sleep(500)
    if (getWebSessionToken() !== session) {
      update.dismiss()
      return 'unavailable'
    }
    try {
      const status = await requestJson<{
        verified: boolean
        clientKind?: string
        clientVersion?: string
        updating?: boolean
        updateProgress?: number | null
      }>('/auth/web-handoff/status', {
        baseUrl: apiOrigin,
        authenticated: true,
        clearOnUnauthorized: false,
        init: { method: 'POST', body: JSON.stringify({ token: handoff }) },
        timeoutMs: 3_000
      })
      update.observe(status)
      if (status.verified === true) {
        if (status.clientKind !== target) return 'unavailable'
        if (target === 'rust') {
          const version = await rustCompatibilityVersion(status.clientVersion)
          if (getWebSessionToken() !== session) return 'unavailable'
          if (!version) return 'outdated'
          localStorage.setItem(PREFERENCE_VERSION_KEY, version)
          authorizeHelper(session, version)
          return 'ready'
        }
        if (status.clientVersion !== expectedVersion(target, standalone) &&
          !(standalone && withinHelperSupportWindow(status.clientVersion))) return 'outdated'
        localStorage.setItem(PREFERENCE_VERSION_KEY, status.clientVersion)
        return 'ready'
      }
    } catch {
      /* The challenge may have expired or the regional API may be reconnecting. */
    }
  }
  update.timeOut()
  console.warn('[HelperLaunch] helper check link was never redeemed', {
    target,
    apiOrigin,
    waitedMs: Date.now() - checkStarted
  })
  return 'unavailable'
}

export async function checkLocalLauncher(
  requested?: LocalLauncher
): Promise<LocalLauncherCheck> {
  // Probe only the requested protocol; do not chain desktop and native checks.
  // Browsers may require consent before opening the registered application.
  const mac = isMacWebPlay()
  const standalone = mac && (requested ? requested === 'rust' : usesStandaloneMacHelper() || !localStorage.getItem(PREFERENCE_KEY))
  const target = mac ? 'electron' : requested ?? 'rust'
  const protocol = target === 'rust' || standalone ? WEB_NATIVE_HELPER_PROTOCOL : WEB_HELPER_PROTOCOL
  if (target === 'rust') await resumeVerifiedHelper()
  const verified = verifiedHelper
  // A second protocol navigation for the check can prevent the browser from
  // opening the actual launch link on the same Reconnect click.
  if (
    target === 'rust' &&
    verified &&
    verified.session === getWebSessionToken() &&
    verified.until > Date.now() &&
    preferredLocalLauncher() === 'rust' &&
    localStorage.getItem(PREFERENCE_VERSION_KEY) === verified.version &&
    localChannel &&
    (await localBridge.isRunning(localChannel))
  ) {
    if (verified !== verifiedHelper || verified.session !== getWebSessionToken()) return null
    return 'rust'
  }
  const result = await probe(protocol, target, standalone)
  if (result === 'ready') {
    if (mac) localStorage.setItem(MAC_HANDLER_KEY, standalone ? 'standalone' : 'desktop')
    localStorage.setItem(PREFERENCE_KEY, target)
    return target
  }
  verifiedHelper = null
  forgetHelper(tabStore())
  readiness = null
  for (const listener of readinessListeners) listener()
  if (result === 'outdated') {
    localStorage.setItem(PREFERENCE_KEY, target)
    localStorage.setItem(PREFERENCE_VERSION_KEY, 'outdated')
  } else if (localStorage.getItem(PREFERENCE_KEY) === target) {
    localStorage.removeItem(PREFERENCE_KEY)
    localStorage.removeItem(PREFERENCE_VERSION_KEY)
  }
  return result === 'outdated' ? `outdated-${target}` : null
}

/** The local helper downloads the replay itself and opens it in the saved game. */
export async function watchDemoWithNativeHelper(matchId: string): Promise<void> {
  if (preferredLocalLauncher() !== 'rust') throw new Error('NATIVE_HELPER_REQUIRED')
  const token = getWebSessionToken()
  if (!token) throw new Error('Authentication required')
  const result = await localRequest({
    action: 'demoWatch',
    apiOrigin: currentApiOrigin(),
    token,
    matchId
  })
  if (!result || typeof result !== 'object' || !('ok' in result) || result.ok !== true)
    throw new Error('MATCH_DEMO_FAILED')
}

/** The local helper resolves approved server IDs through the authenticated API. */
export async function launchPartnerWithNativeHelper(
  serverId: string,
  groupId?: string,
  communityId?: string
): Promise<void> {
  if (preferredLocalLauncher() !== 'rust') throw new Error('NATIVE_HELPER_REQUIRED')
  const token = getWebSessionToken()
  if (!token) throw new Error('Authentication required')
  const settings = await nativeHelperSettings({ action: 'get' })
  if (!settings.cs13FolderPath && !settings.cs16FolderPath) throw new Error('INSTALLATION_REQUIRED')
  if (getWebSessionToken() !== token) throw new Error('SESSION_CHANGED')
  if (settings.lightweightHud) {
    const { useNativeVoiceStore } =
      await import('../renderer/src/features/voice/native-voice.store')
    useNativeVoiceStore.setState({ requestedPartnerId: serverId })
  }
  try {
    const result = await localRequest({
      action: 'partnerLaunch',
      apiOrigin: currentApiOrigin(),
      token,
      serverId,
      groupId,
      communityId
    })
    if (!result || typeof result !== 'object' || !('ok' in result) || result.ok !== true)
      throw new Error('LAUNCH_FAILED')
  } catch (error) {
    const { useNativeVoiceStore } =
      await import('../renderer/src/features/voice/native-voice.store')
    if (useNativeVoiceStore.getState().requestedPartnerId === serverId)
      useNativeVoiceStore.setState({ requestedPartnerId: null })
    throw error
  }
}

// The protocol navigation returns before the Helper even opens. Keep the
// dispatch exclusive through handoff and while this match is downloading.
let dispatch: { matchId: string; until: number } | undefined

export async function launchWithLocalLauncher(
  matchId: string,
  launcher: LocalLauncher
): Promise<void> {
  if (dispatch?.matchId === matchId && Date.now() < dispatch.until) return
  const attempt = { matchId, until: Date.now() + 15_000 }
  dispatch = attempt
  try {
    await openMatchLink(matchId, launcher)
  } catch (error) {
    if (dispatch === attempt) dispatch = undefined
    throw error
  }
  if (launcher === 'rust') void watchMatchFiles(attempt)
}

async function watchMatchFiles(attempt: { matchId: string; until: number }): Promise<void> {
  const session = getWebSessionToken()
  let downloading = false
  const deadline = Date.now() + 5 * 60_000
  while (Date.now() < deadline && dispatch === attempt && getWebSessionToken() === session) {
    await sleep(750)
    const progress = await nativeAssetStatus().catch(() => null)
    if (dispatch !== attempt || getWebSessionToken() !== session) return
    if (!progress && !downloading) return
    if (progress?.matchId === attempt.matchId && (downloading || progress.status === 'syncing')) {
      downloading = true
      for (const listener of assetSyncListeners) listener(progress)
      if (progress.status !== 'syncing') {
        dispatch = undefined
        return
      }
      attempt.until = Date.now() + 5000
    } else if (Date.now() >= attempt.until) {
      break
    }
  }
  if (dispatch === attempt && downloading) {
    for (const listener of assetSyncListeners) listener({ status: 'idle', completedFiles: 0, totalFiles: 0 })
  }
}

async function openMatchLink(
  matchId: string,
  launcher: LocalLauncher
): Promise<void> {
  const launchToken = getWebSessionToken()
  const apiOrigin = currentApiOrigin()
  if (!launchToken) throw new Error('SESSION_CHANGED')
  const handoff = await challenge(apiOrigin)
  if (getWebSessionToken() !== launchToken || currentApiOrigin() !== apiOrigin)
    throw new Error('SESSION_CHANGED')
  const protocol = launcher === 'rust' || usesStandaloneMacHelper() ? WEB_NATIVE_HELPER_PROTOCOL : WEB_HELPER_PROTOCOL
  // No click since the last app link: the browser most likely drops this one, so
  // offer the retry click sooner instead of leaving the player waiting.
  const likelyDropped = appLinks.open(Date.now())
  window.location.href = webHelperLaunchUrl(
    { apiOrigin, matchId, handoff, ...(usesStandaloneMacHelper() ? { voicePttKeys: getPttKeys(), customScoreboardEnabled: readCustomScoreboard() } : {}) },
    import.meta.env.DEV,
    protocol
  )
  void watchHelperLaunch(
    apiOrigin,
    handoff,
    matchId,
    likelyDropped ? HELPER_LAUNCH_DROPPED_NOTICE_MS : HELPER_LAUNCH_NOTICE_MS
  )
}

/** Long enough for a player to answer the browser's "Open the Web Helper?" prompt. */
const HELPER_LAUNCH_NOTICE_MS = 15_000
/** A working helper redeems within a few seconds; a dropped link never does. */
const HELPER_LAUNCH_DROPPED_NOTICE_MS = 6_000
/** The one-time handoff lasts a few minutes; stop watching well before that. */
const HELPER_LAUNCH_WATCH_MS = 120_000
let launchWatch = 0

/**
 * The helper redeems the launch handoff as soon as it starts. If it has not after
 * HELPER_LAUNCH_NOTICE_MS, the browser most likely blocked or is still asking about the
 * helper link, so the player is offered a retry. The notice closes once it starts.
 */
async function watchHelperLaunch(
  apiOrigin: string,
  handoff: string,
  matchId: string,
  noticeMs: number
): Promise<void> {
  const watch = ++launchWatch
  const session = getWebSessionToken()
  const blocked = useHelperLaunchBlockedStore.getState()
  blocked.clear()
  const started = Date.now()
  let statusFailures = 0
  let noticeLogged = false
  const update = createHelperUpdateToast()
  console.info('[HelperLaunch] launch link opened', { matchId, apiOrigin })
  while (Date.now() - started < HELPER_LAUNCH_WATCH_MS) {
    await sleep(1_000)
    if (watch !== launchWatch) {
      update.dismiss()
      return
    }
    if (getWebSessionToken() !== session) {
      update.dismiss()
      blocked.clear(matchId)
      return
    }
    try {
      const status = await requestJson<{ verified: boolean; updating?: boolean; updateProgress?: number | null }>(
        '/auth/web-handoff/status',
        {
          baseUrl: apiOrigin,
          authenticated: true,
          clearOnUnauthorized: false,
          init: { method: 'POST', body: JSON.stringify({ token: handoff }) },
          timeoutMs: 3_000
        }
      )
      if (watch !== launchWatch) {
        update.dismiss()
        return
      }
      update.observe(status)
      // The link did open; the helper is only busy, so a retry would not help.
      if (update.isUpdating()) blocked.clear(matchId)
      if (status.verified === true) {
        console.info('[HelperLaunch] helper redeemed the launch link', {
          matchId,
          elapsedMs: Date.now() - started
        })
        blocked.clear(matchId)
        return
      }
    } catch (error) {
      /* The regional API may be reconnecting; keep watching until the deadline. */
      statusFailures++
      if (statusFailures === 1)
        console.warn('[HelperLaunch] launch status check failed', {
          matchId,
          error: error instanceof Error ? error.message : String(error)
        })
    }
    // Shown once per launch: a player who closes the notice must not get it back every second.
    if (!noticeLogged && !update.isUpdating() && Date.now() - started >= noticeMs) {
      noticeLogged = true
      console.warn('[HelperLaunch] helper has not redeemed the launch link', {
        matchId,
        elapsedMs: Date.now() - started
      })
      blocked.show(matchId)
    }
  }
  update.timeOut()
  if (watch === launchWatch)
    console.warn('[HelperLaunch] helper never redeemed the launch link', {
      matchId,
      watchedMs: HELPER_LAUNCH_WATCH_MS,
      statusFailures
    })
}

let setupGeneration = 0

export function cancelNativeHelperSetup(): void {
  setupGeneration++
}

export async function createNativeHelperSetup(): Promise<{ checkUrl: string; expiresAt: string }> {
  const apiOrigin = currentApiOrigin()
  const { token, expiresAt } = await createChallenge(apiOrigin)
  return {
    checkUrl: webHelperCheckUrl(
      { apiOrigin, handoff: token, localSettings: settingsChannel() },
      import.meta.env.DEV,
      WEB_NATIVE_HELPER_PROTOCOL
    ),
    expiresAt
  }
}

export async function waitForNativeHelperSetup(setup: {
  checkUrl: string
  expiresAt: string
}): Promise<'rust' | 'outdated-rust' | null> {
  const link = parseWebHelperCheckLink(
    setup.checkUrl,
    import.meta.env.DEV,
    WEB_NATIVE_HELPER_PROTOCOL
  )
  if (!link) throw new Error('Invalid native helper setup link')
  const session = getWebSessionToken()
  if (!session) return null
  const generation = ++setupGeneration
  const deadline = Math.min(Date.parse(setup.expiresAt), Date.now() + 120_000)
  const update = createHelperUpdateToast()
  while (generation === setupGeneration && Date.now() < deadline) {
    await sleep(1000)
    if (generation !== setupGeneration) break
    try {
      const status = await requestJson<{
        verified: boolean
        clientKind?: string
        clientVersion?: string
        updating?: boolean
        updateProgress?: number | null
      }>('/auth/web-handoff/status', {
        baseUrl: link.apiOrigin,
        authenticated: true,
        clearOnUnauthorized: false,
        init: { method: 'POST', body: JSON.stringify({ token: link.handoff }) },
        timeoutMs: 3_000
      })
      if (generation !== setupGeneration) break
      update.observe(status)
      if (status.verified === true) {
        if (status.clientKind !== 'rust') return null
        const version = await rustCompatibilityVersion(status.clientVersion)
        if (generation !== setupGeneration) return null
        if (!version) return 'outdated-rust'
        if (getWebSessionToken() !== session) return null
        authorizeHelper(session, version)
        localStorage.setItem(PREFERENCE_KEY, 'rust')
        localStorage.setItem(PREFERENCE_VERSION_KEY, version)
        return 'rust'
      }
    } catch {
      // Keep the bounded setup wait available through transient API failures.
    }
  }
  if (generation === setupGeneration) update.timeOut()
  else update.dismiss()
  return null
}

export async function nativeVoiceStatus(
  matchId: string
): Promise<{ owned: boolean; connected: boolean }> {
  const value = (await localRequest({ action: 'voiceStatus', matchId })) as {
    owned?: unknown
    connected?: unknown
  }
  if (typeof value?.owned !== 'boolean' || typeof value.connected !== 'boolean')
    throw new Error('Invalid native voice status')
  return { owned: value.owned, connected: value.connected }
}

export async function nativeHelperSettings(
  request: NativeHelperSettingsRequest
): Promise<NativeHelperSettings> {
  const value = await localRequest(request)
  if (typeof value !== 'object' || !value) throw new Error('Invalid native helper settings')
  const settings = value as NativeHelperSettings
  if (
    !['win32', 'linux'].includes(settings.platform) ||
    typeof settings.helperVersion !== 'string' ||
    !/^\d{4}\.\d{3,4}\.\d+$/.test(settings.helperVersion) ||
    !Array.isArray(settings.voicePttKeys) ||
    settings.voicePttKeys.length !== 2 ||
    !settings.voicePttKeys.every(
      (key) => typeof key === 'string' && /^[A-Z0-9]{1,16}$/.test(key)
    ) ||
    settings.voicePttKeys[0] === settings.voicePttKeys[1]
  )
    throw new Error('Invalid native voice settings')
  for (const path of [settings.cs13FolderPath, settings.cs16FolderPath])
    if (path !== null && (typeof path !== 'string' || path.length > 4096))
      throw new Error('Invalid helper folder')
  parseGameDisplayPreferences(settings.display)
  parsePlayerPingKey(settings.playerPingKey)
  if (settings.crosshairConfig !== null) parseNativeCrosshairConfig(settings.crosshairConfig)
  if (
    ![
      ...(settings.customScoreboardEnabled === undefined ? [] : [settings.customScoreboardEnabled]),
      settings.fastSwitchEnabled,
      settings.enhancementsEnabled,
      settings.lightweightHud,
      settings.killCardsEnabled,
      settings.nextClientDetected
    ].every((value) => typeof value === 'boolean') ||
    !settings.currentDisplayResolution ||
    ![settings.currentDisplayResolution.width, settings.currentDisplayResolution.height].every(
      (value) => Number.isInteger(value) && value >= 320 && value <= 16384
    )
  )
    throw new Error('Invalid native helper settings')
  return settings
}

export async function nativeHelperPresence(
  activity: NativeHelperPresence | null
): Promise<NativeHelperPresenceStatus> {
  const accountToken = getWebSessionToken()
  const result = (await localRequest({
    action: 'presence',
    activity
  })) as NativeHelperPresenceStatus
  if (
    typeof result?.connected !== 'boolean' ||
    (result.joinSecret !== null &&
      (typeof result.joinSecret !== 'string' ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(result.joinSecret)))
  )
    throw new Error('Invalid native activity response')
  if (result.joinSecret && activity && accountToken && getWebSessionToken() === accountToken) {
    let joined: DiscordPartyJoinResult
    try {
      const body = await requestJson<{ party: import('../shared/party').Party }>('/party/join', {
        authenticated: true,
        init: { method: 'POST', body: JSON.stringify({ secret: result.joinSecret }) }
      })
      joined = { ok: true, party: body.party }
    } catch {
      joined = { ok: false, message: '', code: 'inviteUnavailable' }
    }
    if (getWebSessionToken() === accountToken)
      for (const listener of discordJoinListeners) listener(joined)
  }
  return { connected: result.connected, joinSecret: null }
}

// Reads only model files through the existing origin-bound helper capability.
export async function readNativeModel(path: string): Promise<ArrayBuffer | null> {
  if (preferredLocalLauncher() !== 'rust') return null
  try {
    const result = (await localRequest({ action: 'modelRead', path })) as { data?: unknown }
    if (typeof result?.data !== 'string' || result.data.length > 45_000_000) return null
    const bytes = Uint8Array.from(atob(result.data), (value) => value.charCodeAt(0))
    if (
      bytes.length < 244 ||
      new DataView(bytes.buffer).getInt32(4, true) !== 10 ||
      String.fromCharCode(...bytes.subarray(0, 4)) !== 'IDST'
    )
      return null
    return bytes.buffer
  } catch {
    // Older/disconnected helpers and missing local models use the web fallback.
    return null
  }
}

/**
 * A game file for the replay viewer from the player's own game folder, read by
 * the web helper. Null when there is no helper, an older one, or no such file.
 */
export async function readNativeReplayFile(path: string): Promise<ArrayBuffer | null> {
  const key = replayFileKey(path)
  if (!key || preferredLocalLauncher() !== 'rust') return null
  try {
    const result = (await localRequest({ action: 'replayFileRead', path: key })) as {
      data?: unknown
    }
    if (typeof result?.data !== 'string' || result.data.length > 90_000_000) return null
    const bytes = Uint8Array.from(atob(result.data), (value) => value.charCodeAt(0))
    return bytes.length ? bytes.buffer : null
  } catch {
    // Helpers without this action and missing files fall back to the service.
    return null
  }
}

async function localRequest(
  request:
    | NativeHelperSettingsRequest
    | {
        action: 'partnerLaunch'
        apiOrigin: string
        token: string
        serverId: string
        groupId?: string
        communityId?: string
      }
    | { action: 'presence'; activity: NativeHelperPresence | null }
    | { action: 'modelRead'; path: string }
    | { action: 'replayFileRead'; path: string }
    | { action: 'assetStatus' }
    | { action: 'voiceStatus'; matchId: string }
    | {
        action: 'assetSync'
        apiOrigin: string
        token: string
        repair: boolean
        game?: 'cs13' | 'cs16'
      }
    | { action: 'runtimeCheck' | 'microphone'; apiOrigin: string; token?: string }
    | { action: 'compatibilityPrepare'; apiOrigin: string; token: string; game: 'cs16' | 'cs13' }
    | {
        action: 'compatibilityUpload'
        apiOrigin: string
        token: string
        reportId: string
        previewId: string
      }
    | { action: 'diagnostics'; apiOrigin: string; token: string; matchId?: string }
    | { action: 'demoWatch'; apiOrigin: string; token: string; matchId: string }
    | { action: 'nextClient'; apiOrigin: string; install: boolean }
    | { action: 'nextClientStatus' | 'nextClientCancel' }
    | { action: 'menuFix'; reset: boolean }
    | { action: 'logout'; accountId: string }
    | { action: 'probeNodes'; nodes: { id: string; apiOrigin: string; port: number }[] }
): Promise<unknown> {
  const channel = settingsChannel()
  const response = await localBridge.request(`http://127.0.0.1:${channel.port}/settings`, {
    method: 'POST',
    headers: { authorization: `Bearer ${channel.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(
      ['get', 'choose', 'select', 'save', 'modelRead'].includes(request.action) &&
        getWebSessionToken()
        ? {
            action: 'partnerSettings',
            apiOrigin: currentApiOrigin(),
            token: getWebSessionToken(),
            request
          }
        : request
    ),
    signal: AbortSignal.timeout(
      [
        'get',
        'choose',
        'runtimeCheck',
        'nextClient',
        'microphone',
        'diagnostics',
        'compatibilityPrepare',
        'compatibilityUpload',
        'partnerLaunch',
        'demoWatch'
      ].includes(request.action)
        ? 300_000
        : request.action === 'replayFileRead'
          ? 30_000
          : 5_000
    ),
    credentials: 'omit',
    redirect: 'error'
  })
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null)
    const invalidInstallation =
      response.status === 400 &&
      body !== null &&
      typeof body === 'object' &&
      'code' in body &&
      body.code === 'INVALID_GAME_INSTALLATION'
    const diagnosticCode =
      body &&
      typeof body === 'object' &&
      'code' in body &&
      typeof body.code === 'string' &&
      /^[A-Z0-9_]{3,64}$/.test(body.code)
        ? body.code
        : 'unavailable'
    const code =
      response.status === 429 ? 'busy' : invalidInstallation ? 'invalidInstallation' : 'unavailable'
    console.warn('[NativeHelper] Settings request rejected', {
      action: request.action,
      status: response.status,
      code: response.status === 429 ? 'busy' : diagnosticCode
    })
    throw Object.assign(new Error('Native helper settings unavailable'), {
      code,
      diagnosticCode
    })
  }
  return await response.json()
}
