import { isMacWebPlay } from '../shared/web-helper-link'
import { isPartnerHost, setPartnerApiOrigin } from './partner-runtime'
import { matchNotificationCopy } from '../shared/match-notification-copy'
import { parseMatchmakingActivity } from '../shared/matchmaking-activity'
import { parseMatchmakingMapCatalog } from '../shared/matchmaking-map-catalog'
import type {
  MatchmakingApi,
  MatchmakingEvent,
  MatchmakingNode,
  MatchmakingPreferences,
  MatchmakingServerMessage
} from '../shared/matchmaking'
import { manualConnectionCommand, markCommunityNodes } from '../shared/matchmaking'
import {
  currentApiOrigin,
  getWebSessionToken,
  onWebSessionChange,
  requestJson
} from './browser-session'
import { webSteamLaunchUrl } from './steam-launch'
import { isMobileWeb } from '../renderer/src/web-runtime'
import {
  fastestSample,
  parseLatencyMemory,
  steadyLatency,
  type LatencyMemory
} from '../shared/latency-memory'
import {
  nativeHelperReadiness,
  isNativeCompetitiveReady,
  isNativeGameReady,
  onNativeReadiness,
  startNativeVoice,
  nativeHelperSettings,
  nativeHelperPresence,
  createNativeHelperSetup,
  waitForNativeHelperSetup,
  cancelNativeHelperSetup,
  cachedLocalLauncherStatus,
  checkLocalLauncher,
  launchWithLocalLauncher,
  preferredLocalLauncher,
  nativeProbeNodes
} from './local-play'

const ALLOW_EXPANSION_KEY = '16competitive.web.allow-region-expansion'
const SELECTED_NODE_KEY = '16competitive.web.selected-node'
const AUTO_LAUNCH_KEY = '16competitive.web.auto-launched-match'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const listeners = new Set<(event: MatchmakingEvent) => void>()
let socket: WebSocket | null = null
let socketToken: string | null = null
let connectPromise: Promise<void> | null = null
let resolveConnect: (() => void) | null = null
let rejectConnect: ((error: Error) => void) | null = null
let reconnectTimer: number | null = null
let heartbeatTimer: number | null = null
let authenticated = false
/** A server from before phones were let in refuses a sign-in that carries `mobile`. */
let mobileFlagRefused = false
/** A phone or tablet can browse but not play; friends see it as "Mobile". */
const mobileFlag = (): { mobile?: true } =>
  isMobileWeb() && !mobileFlagRefused ? { mobile: true } : {}
let sentClientMode: 'web' | 'desktop' = 'web'
let capabilityAuthentication: Promise<void> | null = null
let capabilityAuthenticated: (() => void) | null = null
let stopNativeVoice: (() => void) | null = null
let navigating = false
let nodesCache: MatchmakingNode[] = []
let nodesCacheUpdatedAt = 0
let lastConnection: Extract<MatchmakingServerMessage, { type: 'match_connect' }> | null = null
let warmupConnection: Extract<MatchmakingServerMessage, { type: 'match_connect' }> | null = null
let warmupMatchId: string | null = null
let readyNotificationKey: string | null = null
let readyNotification: Notification | null = null
let currentReadyCheck: Extract<MatchmakingServerMessage, { type: 'match_ready_check' }> | null =
  null
const defaultTitle = document.title

const clearReadyAlert = (): void => {
  readyNotification?.close()
  readyNotification = null
  readyNotificationKey = null
  currentReadyCheck = null
  document.title = defaultTitle
}

const alertReadyCheck = (
  message: Extract<MatchmakingServerMessage, { type: 'match_ready_check' }>
): void => {
  if (Date.parse(message.deadline) <= Date.now()) return
  currentReadyCheck = message
  const key = `${message.matchId}:${message.deadline}`
  if (readyNotificationKey === key && (!document.hidden || readyNotification)) return
  readyNotification?.close()
  readyNotificationKey = key
  const appName =
    document.querySelector<HTMLMetaElement>('meta[name="16c-brand-only"]')?.content ??
    '1.6 Competitive'
  const copy = matchNotificationCopy(currentLanguage(), appName)
  document.title = `${copy.title} — ${appName}`
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted')
    return
  try {
    readyNotification = new Notification(copy.title, {
      body: copy.body,
      tag: `match-ready-${message.matchId}`,
      requireInteraction: true
    })
    readyNotification.onclick = () => {
      window.focus()
      readyNotification?.close()
      readyNotification = null
    }
  } catch (error) {
    console.warn('[WebMatchmaking] could not show ready notification', error)
  }
}

const emit = (event: MatchmakingEvent): void => {
  for (const listener of listeners) listener(event)
}

const websocketUrl = (baseUrl = currentApiOrigin()): string => {
  const url = new URL('/matchmaking/ws', baseUrl)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.toString()
}

const currentLanguage = (): string => {
  const language = (localStorage.getItem('16competitive.language') ?? navigator.language)
    .toLowerCase()
    .split('-')[0]
  return /^[a-z]{2,3}$/.test(language) ? language : 'en'
}

const send = (message: Record<string, unknown>): void => {
  if (!socket || socket.readyState !== WebSocket.OPEN) {
    throw new Error('Matchmaking is not connected')
  }
  socket.send(JSON.stringify(message))
}

onNativeReadiness(() => {
  stopNativeVoice?.()
  stopNativeVoice = isNativeCompetitiveReady()
    ? startNativeVoice((matchId, active, channel) => {
        emit({
          type: 'voice_signal',
          context: { kind: 'match', id: matchId },
          fromPlayerId: '__16competitive_ptt__',
          signalType: 'ice',
          signal: JSON.stringify({ type: 'ptt', active, channel })
        })
      })
    : null
  synchronizeNativeCapability()
})

function synchronizeNativeCapability(): void {
  const token = getWebSessionToken()
  if (!token || socket?.readyState !== WebSocket.OPEN || !authenticated) return
  const mode = isNativeCompetitiveReady() ? 'desktop' : 'web'
  if (sentClientMode === mode) return
  sentClientMode = mode
  capabilityAuthentication = new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error('Native matchmaking authentication timed out')),
      10_000
    )
    capabilityAuthenticated = () => {
      window.clearTimeout(timer)
      resolve()
    }
  })
  // The next queue request awaits the server's acknowledgement of this change.
  void capabilityAuthentication.catch(() => undefined)
  send({
    type: 'authenticate',
    token,
    client: mode,
    globalChatLanguage: currentLanguage(),
    ...mobileFlag()
  })
}

const clearTimers = (): void => {
  if (reconnectTimer !== null) window.clearTimeout(reconnectTimer)
  if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer)
  reconnectTimer = null
  heartbeatTimer = null
}

const sameOrigin = (url: string): boolean => {
  try {
    return new URL(url).origin === currentApiOrigin()
  } catch {
    return false
  }
}

const createHandoffUrl = async (
  publicApiUrl: string,
  selectedNodeId?: string | null
): Promise<string> => {
  const target = new URL('/pwa/', publicApiUrl)
  if (selectedNodeId !== undefined) {
    target.searchParams.set('selectedNode', selectedNodeId ?? 'automatic')
  }
  if (!getWebSessionToken()) return target.toString()
  const handoff = await requestJson<{ token: string }>('/auth/web-handoff', {
    authenticated: true,
    init: { method: 'POST' }
  })
  target.searchParams.set('handoff', handoff.token)
  return target.toString()
}

export const navigateToNode = async (
  publicApiUrl: string,
  selectedNodeId?: string | null,
  destination?: 'custom'
): Promise<void> => {
  if (sameOrigin(publicApiUrl)) return
  const roomHash = destination === 'custom' ? '#custom-game' : ''
  if (isPartnerHost()) {
    // Sessions are already shared by regional APIs. Preserve the partner URL.
    setPartnerApiOrigin(publicApiUrl)
    if (selectedNodeId) localStorage.setItem(SELECTED_NODE_KEY, selectedNodeId)
    else if (selectedNodeId === null) localStorage.removeItem(SELECTED_NODE_KEY)
    navigating = true
    clearTimers()
    socket?.close()
    if (roomHash) history.replaceState(history.state, '', roomHash)
    window.location.reload()
    return
  }
  const targetUrl = await createHandoffUrl(publicApiUrl, selectedNodeId)
  navigating = true
  clearTimers()
  socket?.close()
  window.location.assign(targetUrl + roomHash)
}

let manualConnectionMatchId: string | null = null
let manualConnectionMode: string | null = null

const resetSessionConnection = (): void => {
  const previous = socket
  socket = null
  socketToken = null
  authenticated = false
  clearTimers()
  clearReadyAlert()
  rejectConnect?.(new Error('SESSION_CHANGED'))
  connectPromise = null
  resolveConnect = null
  rejectConnect = null
  capabilityAuthentication = null
  capabilityAuthenticated = null
  stopNativeVoice?.()
  stopNativeVoice = null
  lastConnection = null
  warmupConnection = null
  warmupMatchId = null
  manualConnectionMatchId = null
  manualConnectionMode = null
  sessionStorage.removeItem(AUTO_LAUNCH_KEY)
  previous?.close()
  emit({ type: 'connection_state', state: 'disconnected' })
}
onWebSessionChange(resetSessionConnection)

const getManualConnection = async (matchId: string): Promise<unknown> =>
  requestJson<unknown>(`/matchmaking/matches/${encodeURIComponent(matchId)}/manual-connection`, {
    authenticated: true,
    init: { method: 'POST' },
    timeoutMs: 15_000
  })

const launchCounterStrike = async (requestedMatchId?: string): Promise<void> => {
  const launchToken = getWebSessionToken()
  if (!launchToken) throw new Error('SESSION_CHANGED')
  const target =
    requestedMatchId && requestedMatchId === warmupMatchId ? warmupConnection : lastConnection
  if (!target || (requestedMatchId && target.matchId !== requestedMatchId))
    throw new Error('The match server is not ready yet.')
  const matchId = target.matchId
  if (
    !UUID_PATTERN.test(matchId) ||
    (matchId !== manualConnectionMatchId && matchId !== warmupMatchId)
  )
    throw new Error('This match is no longer available.')
  if (isMacWebPlay() && manualConnectionMode?.startsWith('cs13_'))
    throw new Error('Mac Web Play supports Counter-Strike 1.6.')
  const launcher = preferredLocalLauncher() ?? (isMacWebPlay() ? 'electron' : null)
  if (launcher) {
    await launchWithLocalLauncher(matchId, launcher)
    return
  }
  if (manualConnectionMode === 'cs13_3v3' || manualConnectionMode === 'cs13_1v1')
    throw new Error('Install and check a local launcher before opening a Counter-Strike 1.3 match.')
  const connection = await getManualConnection(matchId)
  if (getWebSessionToken() !== launchToken) throw new Error('SESSION_CHANGED')
  if (
    (target.whileQueued ? warmupConnection : lastConnection)?.matchId !== matchId ||
    (target.whileQueued ? warmupMatchId : manualConnectionMatchId) !== matchId
  )
    throw new Error('This match is no longer available.')
  window.location.href = webSteamLaunchUrl(connection)
}

const autoLaunchWithHelper = (matchId: string): void => {
  if (!preferredLocalLauncher()) return
  const previous = sessionStorage.getItem(AUTO_LAUNCH_KEY)
  const [previousId, previousAt] = previous?.split(':') ?? []
  if (previousId === matchId && Date.now() - Number(previousAt) <= 6 * 60 * 60_000) return
  const marker = `${matchId}:${Date.now()}`
  sessionStorage.setItem(AUTO_LAUNCH_KEY, marker)
  void launchCounterStrike(matchId).catch((error) => {
    if (sessionStorage.getItem(AUTO_LAUNCH_KEY) === marker)
      sessionStorage.removeItem(AUTO_LAUNCH_KEY)
    console.warn('[WebMatchmaking] automatic game launch failed', error)
  })
}

const handleMessage = async (message: MatchmakingServerMessage): Promise<void> => {
  if (message.type === 'connected') {
    const token = getWebSessionToken()
    if (!token) {
      rejectConnect?.(new Error('Sign in before connecting to matchmaking.'))
      return
    }
    sentClientMode = isNativeCompetitiveReady() ? 'desktop' : 'web'
    send({
      type: 'authenticate',
      token,
      client: sentClientMode,
      globalChatLanguage: currentLanguage(),
      ...mobileFlag()
    })
    return
  }

  if (message.type === 'party_presence_ping') {
    send({ type: 'party_presence_pong', nonce: message.nonce })
    emit(message)
    return
  }

  if (message.type === 'authenticated') {
    capabilityAuthenticated?.()
    capabilityAuthenticated = null
    authenticated = true
    emit(message)
    emit({
      type: 'connection_endpoint',
      apiUrl: currentApiOrigin(),
      websocketUrl: websocketUrl()
    })
    resolveConnect?.()
    resolveConnect = null
    rejectConnect = null
    connectPromise = null
    heartbeatTimer = window.setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN && authenticated) {
        socket.send(JSON.stringify({ type: 'ping' }))
      }
    }, 20_000)
    return
  }

  if (message.whileQueued) {
    if (message.type === 'match_found' || message.type === 'match_roster') {
      if (warmupMatchId !== message.matchId) warmupConnection = null
      warmupMatchId = message.matchId
    } else if (message.type === 'match_connect' && warmupMatchId === message.matchId)
      warmupConnection = message
    else if (
      (message.type === 'match_cancelled' || message.type === 'match_finished') &&
      warmupMatchId === message.matchId
    ) {
      warmupConnection = null
      warmupMatchId = null
    }
    emit(message)
    if (message.type === 'match_connect' && warmupConnection === message)
      autoLaunchWithHelper(message.matchId)
    return
  }

  if (message.type === 'match_found' || message.type === 'match_roster') {
    // Queue access is enforced by the backend, including admin enabled Ranked Web Play.
    manualConnectionMatchId = message.matchId
    manualConnectionMode = message.mode
    emit(message)
    emit({
      type: 'match_assets_progress',
      matchId: message.matchId,
      status: 'ready',
      completedFiles: 0,
      totalFiles: 0
    })
    if (message.hostApiUrl && !sameOrigin(message.hostApiUrl)) {
      await navigateToNode(message.hostApiUrl)
    }
    return
  }

  if (
    (message.type === 'match_cancelled' || message.type === 'match_finished') &&
    manualConnectionMatchId === message.matchId
  ) {
    manualConnectionMatchId = null
    manualConnectionMode = null
    lastConnection = null
  }

  if (message.type === 'match_connect') {
    clearReadyAlert()
    lastConnection = message
    emit(message)
    autoLaunchWithHelper(message.matchId)
    return
  }

  if (message.type === 'match_ready_check') alertReadyCheck(message)
  if (
    message.type === 'match_countdown' ||
    message.type === 'match_cancelled' ||
    message.type === 'queue_left'
  ) {
    clearReadyAlert()
  }

  emit(message)
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (currentReadyCheck) alertReadyCheck(currentReadyCheck)
    return
  }
  readyNotification?.close()
  readyNotification = null
  if (navigating || !getWebSessionToken()) return
  if (socket?.readyState === WebSocket.OPEN && authenticated) {
    send({ type: 'get_queue_status' })
  } else {
    void openSocket().catch(() => undefined)
  }
})

const openSocket = (): Promise<void> => {
  const token = getWebSessionToken()
  if (!token) return Promise.reject(new Error('SESSION_CHANGED'))
  if (socketToken !== token) resetSessionConnection()
  if (socket?.readyState === WebSocket.OPEN && authenticated) return Promise.resolve()
  if (connectPromise) return connectPromise

  emit({ type: 'connection_state', state: socket ? 'reconnecting' : 'connecting' })
  authenticated = false
  socket?.close()
  socket = new WebSocket(websocketUrl())
  const openedSocket = socket
  socketToken = token
  const isCurrent = (): boolean => socket === openedSocket && getWebSessionToken() === token

  connectPromise = new Promise<void>((resolve, reject) => {
    resolveConnect = resolve
    rejectConnect = reject
  })

  socket.addEventListener('message', (event) => {
    if (!isCurrent()) return
    try {
      const message = JSON.parse(String(event.data)) as MatchmakingServerMessage
      if (
        !authenticated &&
        Object.keys(mobileFlag()).length > 0 &&
        (message as { type?: string }).type === 'validation'
      ) {
        // An older server: sign in again the way it expects. The phone then shows as "Online".
        mobileFlagRefused = true
        const token = getWebSessionToken()
        if (token)
          send({
            type: 'authenticate',
            token,
            client: sentClientMode,
            globalChatLanguage: currentLanguage()
          })
        return
      }
      void handleMessage(message).catch((error) => {
        console.error('[WebMatchmaking] event handling failed', error)
      })
    } catch {
      console.warn('[WebMatchmaking] ignored invalid websocket message')
    }
  })

  socket.addEventListener('error', () => {
    if (!isCurrent()) return
    rejectConnect?.(new Error('Could not connect to matchmaking.'))
  })

  socket.addEventListener('close', () => {
    if (!isCurrent()) return
    const pendingReject = rejectConnect
    authenticated = false
    capabilityAuthentication = null
    capabilityAuthenticated = null
    connectPromise = null
    resolveConnect = null
    rejectConnect = null
    pendingReject?.(new Error('Matchmaking connection closed.'))
    if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer)
    heartbeatTimer = null
    if (navigating) return
    emit({ type: 'connection_state', state: 'disconnected' })
    if (getWebSessionToken()) {
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null
        void openSocket().catch(() => undefined)
      }, 1500)
    }
  })

  return connectPromise
}

const LATENCY_MEMORY_KEY = '16competitive.nodeLatency'

const steadyLatencies = (nodes: MatchmakingNode[]): MatchmakingNode[] => {
  const now = Date.now()
  let memory: LatencyMemory = {}
  try {
    memory = parseLatencyMemory(localStorage.getItem(LATENCY_MEMORY_KEY), now)
  } catch {
    // Storage may be unavailable in private browsing.
  }
  const steadied = nodes.map((node) => ({
    ...node,
    latencyMs: steadyLatency(memory, node.id, node.latencyMs ?? null, now)
  }))
  try {
    localStorage.setItem(LATENCY_MEMORY_KEY, JSON.stringify(memory))
  } catch {
    // Storage may be unavailable in private browsing.
  }
  return steadied
}

const probeNode = async (node: MatchmakingNode): Promise<number | null> => {
  const samples: number[] = []
  // The first request pays for DNS and TLS; later ones reuse the connection.
  for (let index = 0; index < 4; index += 1) {
    const started = performance.now()
    try {
      const url = new URL('/health', node.publicApiUrl)
      url.searchParams.set('webProbe', String(Date.now()) + String(index))
      await fetch(url, {
        mode: sameOrigin(node.publicApiUrl) ? 'cors' : 'no-cors',
        cache: 'no-store',
        signal: AbortSignal.timeout(2500)
      })
      samples.push(performance.now() - started)
    } catch {
      // Leave unreachable nodes without a latency.
    }
  }
  return fastestSample(samples.length > 1 ? samples.slice(1) : samples)
}

const getNodes = async (): Promise<MatchmakingNode[]> => {
  if (nodesCache.length > 0 && Date.now() - nodesCacheUpdatedAt < 15_000) return nodesCache
  const body = await requestJson<{ nodes: MatchmakingNode[] }>('/nodes')
  let nativeLatency: Map<string, number | null> | null = null
  if (preferredLocalLauncher() === 'rust' && body.nodes.every((node) => node.latencyProbe?.port)) {
    try {
      nativeLatency = await nativeProbeNodes(body.nodes)
    } catch (error) {
      console.warn('[WebMatchmaking] native latency probe failed', error)
    }
  }
  const measured = nativeLatency
    ? body.nodes.map((node) => ({ ...node, latencyMs: nativeLatency.get(node.id) ?? null }))
    : await Promise.all(
        body.nodes.map(async (node) => ({ ...node, latencyMs: await probeNode(node) }))
      )
  // A community's own site defaults its players to the server that community hosts. The
  // community comes from the page address, which only a browser page has; that module also
  // records the referral when it loads, so it is loaded here and not at the top of this file.
  const communityId =
    typeof location === 'undefined'
      ? null
      : (await import('./partner-attribution')).getBrowserPartnerId()
  nodesCache = markCommunityNodes(steadyLatencies(measured), communityId)
  nodesCacheUpdatedAt = Date.now()
  return nodesCache
}

const preferences = (): MatchmakingPreferences => {
  const selectedNodeId = localStorage.getItem(SELECTED_NODE_KEY)
  return {
    selectedNodeId: nodesCache.some((node) => node.id === selectedNodeId && node.available)
      ? selectedNodeId
      : null,
    allowRegionExpansion: localStorage.getItem(ALLOW_EXPANSION_KEY) !== 'false'
  }
}

export const browserMatchmakingApi: MatchmakingApi = {
  checkLocalLauncher,
  nativeHelperSettings,
  nativeHelperReadiness: () => nativeHelperReadiness(true),
  nativeHelperPresence,
  createNativeHelperSetup,
  waitForNativeHelperSetup,
  cancelNativeHelperSetup,
  cachedLocalLauncherStatus,
  async joinWarmup(mode, selection) {
    const mapIds = typeof selection === 'string' ? [selection] : selection
    await openSocket()
    send({ type: 'join_warmup', mode, mapIds })
  },
  async leaveWarmup() {
    await openSocket()
    send({ type: 'leave_warmup' })
    warmupConnection = null
    warmupMatchId = null
  },
  async leaveDropIn(matchId) {
    if (!/^[a-f0-9-]{36}$/i.test(matchId)) throw new Error('Invalid match')
    await openSocket()
    send({ type: 'leave_drop_in', matchId })
  },
  async leaveFfa(matchId) {
    if (!/^[a-f0-9-]{36}$/i.test(matchId)) throw new Error('Invalid FFA session')
    await openSocket()
    send({ type: 'leave_ffa', matchId })
  },
  connect: openSocket,

  getNodes,

  async getActivity(regions) {
    const query = regions?.length
      ? `?regions=${encodeURIComponent([...new Set(regions)].join(','))}`
      : ''
    return parseMatchmakingActivity(
      await requestJson<unknown>(`/stats/matchmaking-activity${query}`)
    )
  },

  async getOnlinePlayers() {
    const body = await requestJson<{ onlinePlayers: number }>('/online-players')
    if (!Number.isInteger(body.onlinePlayers) || body.onlinePlayers < 0) {
      throw new Error('Could not load online player count')
    }
    return body.onlinePlayers
  },

  async selectNode(nodeId) {
    const nodes = nodesCache.length ? nodesCache : await getNodes()
    const target = nodeId ? nodes.find((node) => node.id === nodeId) : null
    if (nodeId && !target) throw new Error('Selected matchmaking region is unavailable.')
    if (nodeId) localStorage.setItem(SELECTED_NODE_KEY, nodeId)
    else localStorage.removeItem(SELECTED_NODE_KEY)
    if (target && !sameOrigin(target.publicApiUrl)) {
      await navigateToNode(target.publicApiUrl, target.id)
    }
    return preferences()
  },

  async getPreferences() {
    if (!nodesCache.length) await getNodes().catch(() => [])
    return preferences()
  },

  async setAllowRegionExpansion(value) {
    localStorage.setItem(ALLOW_EXPANSION_KEY, value ? 'true' : 'false')
    return preferences()
  },

  async joinQueue(mode, mapIds, allowRegionExpansion, preferredRegion, eligibleRegions, withBots) {
    await openSocket()
    if (preferredLocalLauncher() === 'rust') await nativeHelperReadiness()
    synchronizeNativeCapability()
    if (capabilityAuthentication) await capabilityAuthentication
    send({
      type: 'join_queue',
      mode,
      mapIds,
      allowRegionExpansion,
      rejoinWarmup: true,
      ...(withBots === true ? { withBots: true } : {}),
      ...(preferredRegion ? { preferredRegion } : {}),
      ...(eligibleRegions?.length ? { eligibleRegions } : {})
    })
  },

  async playWithBots() {
    await openSocket()
    send({ type: 'play_with_bots' })
  },

  async leaveQueue() {
    await openSocket()
    send({ type: 'leave_queue' })
  },

  async getQueueStatus() {
    await openSocket()
    send({ type: 'get_queue_status' })
  },

  async getMaps() {
    const body = await requestJson<unknown>('/matchmaking/maps', {
      authenticated: true
    })
    const catalog = parseMatchmakingMapCatalog(body)
    // Queue modes outside webModes need the native helper. Custom-room modes
    // are decided by the backend (customEnabled) and stay usable without it.
    return {
      ...catalog,
      maps: catalog.maps.map((map) => ({
        ...map,
        supportedModes: map.supportedModes.filter(
          (mode) =>
            (!isMacWebPlay() && mode.startsWith('cs13_')) ||
            map.webModes.includes(mode) ||
            isNativeGameReady(mode.startsWith('cs13_') ? 'cs13' : 'cs16')
        )
      }))
    }
  },

  async respondReady(matchId, accepted) {
    await openSocket()
    send({ type: 'match_ready_response', matchId, accepted })
  },

  async reconnectGame(matchId) {
    await launchCounterStrike(matchId)
  },

  async copyConnection(matchId) {
    const target = matchId === warmupMatchId ? warmupConnection : lastConnection
    if (!UUID_PATTERN.test(matchId) || target?.matchId !== matchId) {
      throw new Error('This match is no longer available.')
    }
    const connection = await getManualConnection(matchId)
    await navigator.clipboard.writeText(manualConnectionCommand(connection))
  },

  async reportPlayer(matchId, targetPlayerId, reason, description) {
    if (!UUID_PATTERN.test(matchId) || !UUID_PATTERN.test(targetPlayerId)) {
      throw new Error('Invalid match or player.')
    }
    await requestJson(`/matches/${matchId}/reports`, {
      authenticated: true,
      init: {
        method: 'POST',
        body: JSON.stringify({ targetPlayerId, reason, description: description.trim() })
      }
    })
  },

  async voiceJoin(context) {
    await openSocket()
    send({ type: 'voice_join', context })
  },

  async voiceLeave() {
    if (socket?.readyState === WebSocket.OPEN) send({ type: 'voice_leave' })
  },

  async voiceSignal(targetPlayerId, signalType, signal) {
    await openSocket()
    send({ type: 'voice_signal', targetPlayerId, signalType, signal })
  },

  onEvent(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }
}

export const browserPartyRealtime = {
  async sendMessage(message: string): Promise<void> {
    await openSocket()
    send({ type: 'party_chat_send', message: message.trim() })
  },
  async sendGlobalMessage(message: string, scope: 'global' | 'language'): Promise<void> {
    await openSocket()
    send({ type: 'global_chat_send', scope, message: message.trim() })
  },
  async setGlobalChatLanguage(language: string): Promise<void> {
    await openSocket()
    send({ type: 'global_chat_set_language', language })
  }
}

export const launchBrowserMatch = launchCounterStrike
