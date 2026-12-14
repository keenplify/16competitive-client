import { parseMatchmakingActivity, type MatchmakingActivity } from '../shared/matchmaking-activity'
import { app } from 'electron'
import { randomBytes } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { getSessionToken } from './auth'
import { API_BASE_URL, LOCAL_DEVELOPMENT, nativeHelperApiUrl } from './config'
import { isLoopbackBackend } from './backend-policy'
import {
  compareAutomaticNodes,
  markCommunityNodes,
  type MatchmakingNode,
  type MatchmakingPreferences
} from '../shared/matchmaking'

type MeasuredMatchmakingNode = MatchmakingNode & { latencyMs: number | null }

const LATENCY_PROBE_TIMEOUT_MS = 1_500
const MAX_PREFERRED_LATENCY_MS = 300
const RECENT_UDP_PING_MAX_AGE_MS = 15 * 60_000
const FALLBACK_NODE_DISCOVERY_ORIGINS = [
  'https://euw.16competitive.papamo.dev',
  'https://na.16competitive.papamo.dev',
  'https://sa.16competitive.papamo.dev'
] as const

const preferencesPath = (): string => join(app.getPath('userData'), 'matchmaking-preferences.json')
const recentUdpPingsPath = (): string => join(app.getPath('userData'), 'matchmaking-udp-pings.json')
const recentUdpPings = new Map<string, { latencyMs: number; observedAt: number }>()
let recentUdpPingsLoaded: Promise<void> | null = null

const udpPingKey = (node: MatchmakingNode): string =>
  `${node.id}|${node.latencyProbe?.host ?? ''}:${node.latencyProbe?.port ?? ''}`

const loadRecentUdpPings = (): Promise<void> => {
  recentUdpPingsLoaded ??= readFile(recentUdpPingsPath(), 'utf8')
    .then((contents) => {
      const parsed: unknown = JSON.parse(contents)
      if (!isObject(parsed)) return
      const now = Date.now()
      for (const [key, value] of Object.entries(parsed)) {
        if (
          isObject(value) &&
          typeof value.latencyMs === 'number' &&
          Number.isFinite(value.latencyMs) &&
          value.latencyMs >= 0 &&
          typeof value.observedAt === 'number' &&
          value.observedAt <= now &&
          now - value.observedAt <= RECENT_UDP_PING_MAX_AGE_MS
        ) {
          recentUdpPings.set(key, { latencyMs: value.latencyMs, observedAt: value.observedAt })
        }
      }
    })
    .catch(() => undefined)
  return recentUdpPingsLoaded
}

const saveRecentUdpPings = async (): Promise<void> => {
  const destination = recentUdpPingsPath()
  const temporary = `${destination}.${randomBytes(6).toString('hex')}.tmp`
  await mkdir(dirname(destination), { recursive: true })
  await writeFile(temporary, JSON.stringify(Object.fromEntries(recentUdpPings)), { mode: 0o600 })
  await rename(temporary, destination)
}
let recentUdpPingWrite: Promise<void> = Promise.resolve()
const scheduleRecentUdpPingSave = (): void => {
  recentUdpPingWrite = recentUdpPingWrite.then(saveRecentUdpPings).catch(() => undefined)
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isApiUrl = (value: unknown): value is string => {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return (
      (url.protocol === 'https:' || (LOCAL_DEVELOPMENT && isLoopbackBackend(value))) &&
      !url.username &&
      !url.password
    )
  } catch {
    return false
  }
}

const isLatencyProbe = (value: unknown): value is NonNullable<MatchmakingNode['latencyProbe']> => {
  if (!isObject(value)) return false
  const { host, port } = value
  return (
    typeof host === 'string' &&
    host.length > 0 &&
    host.length <= 253 &&
    typeof port === 'number' &&
    Number.isInteger(port) &&
    port > 0 &&
    port <= 65_535
  )
}

const isPlayWindow = (value: unknown): value is NonNullable<MatchmakingNode['playWindow']> => {
  if (
    !isObject(value) ||
    typeof value.timeZone !== 'string' ||
    value.timeZone.length === 0 ||
    value.timeZone.length > 64 ||
    typeof value.startsAt !== 'string' ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.startsAt) ||
    typeof value.endsAt !== 'string' ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.endsAt) ||
    value.startsAt === value.endsAt ||
    typeof value.bonusPoints !== 'number' ||
    !Number.isSafeInteger(value.bonusPoints) ||
    value.bonusPoints <= 0 ||
    value.bonusPoints > 10_000
  )
    return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value.timeZone })
    return true
  } catch {
    return false
  }
}

const COMMUNITY_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const isNode = (value: unknown): value is MatchmakingNode =>
  isObject(value) &&
  typeof value.id === 'string' &&
  value.id.length > 0 &&
  value.id.length <= 80 &&
  typeof value.region === 'string' &&
  value.region.length > 0 &&
  value.region.length <= 32 &&
  isApiUrl(value.publicApiUrl) &&
  (value.playWindow === undefined || value.playWindow === null || isPlayWindow(value.playWindow)) &&
  (value.latencyProbe === undefined || isLatencyProbe(value.latencyProbe)) &&
  typeof value.capacity === 'number' &&
  Number.isFinite(value.capacity) &&
  typeof value.activeConnections === 'number' &&
  Number.isFinite(value.activeConnections) &&
  typeof value.activeMatches === 'number' &&
  Number.isFinite(value.activeMatches) &&
  (value.communityId === undefined ||
    value.communityId === null ||
    (typeof value.communityId === 'string' && COMMUNITY_ID.test(value.communityId))) &&
  typeof value.available === 'boolean'

const measuredLatency = (node: MatchmakingNode): number | null => {
  const latencyMs = (node as Partial<MeasuredMatchmakingNode>).latencyMs
  return typeof latencyMs === 'number' && Number.isFinite(latencyMs) ? latencyMs : null
}

const isUsablePreference = (node: MatchmakingNode): boolean => {
  const latencyMs = measuredLatency(node)
  return node.available && latencyMs !== null && Math.round(latencyMs) < MAX_PREFERRED_LATENCY_MS
}

const probeUdpLatency = (
  probe: NonNullable<MatchmakingNode['latencyProbe']>
): Promise<number | null> =>
  new Promise((resolve) => {
    const socket = createSocket('udp4')
    const nonce = randomBytes(16)
    const startedAt = performance.now()
    let settled = false
    const finish = (latencyMs: number | null): void => {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      socket.close()
      resolve(latencyMs)
    }
    const timeout = setTimeout(() => finish(null), LATENCY_PROBE_TIMEOUT_MS)
    socket.once('error', () => finish(null))
    socket.on('message', (message) => {
      if (message.length === nonce.length && message.equals(nonce)) {
        finish(Math.max(0, Math.round(performance.now() - startedAt)))
      }
    })
    socket.send(nonce, probe.port, probe.host, (error) => {
      if (error) finish(null)
    })
  })

const probeNodeUdpLatency = async (
  node: MatchmakingNode
): Promise<{ latencyMs: number | null; fresh: boolean }> => {
  const key = udpPingKey(node)
  const fresh =
    node.available && node.latencyProbe ? await probeUdpLatency(node.latencyProbe) : null
  if (fresh !== null) {
    recentUdpPings.set(key, { latencyMs: fresh, observedAt: Date.now() })
    return { latencyMs: fresh, fresh: true }
  }
  const previous = recentUdpPings.get(key)
  return {
    latencyMs:
      previous && Date.now() - previous.observedAt <= RECENT_UDP_PING_MAX_AGE_MS
        ? previous.latencyMs
        : null,
    fresh: false
  }
}

const attachNodeLatencies = async (nodes: MatchmakingNode[]): Promise<MatchmakingNode[]> => {
  await loadRecentUdpPings()
  const measured = await Promise.all(
    nodes.map(async (node) => {
      const { latencyMs, fresh } = await probeNodeUdpLatency(node)
      return { ...node, latencyMs, udpProbeFresh: fresh }
    })
  )
  if (measured.some((node) => node.udpProbeFresh)) scheduleRecentUdpPingSave()
  return measured
}

const reportNodeLatencies = async (nodes: MatchmakingNode[], token: string): Promise<void> => {
  const measurements = nodes.flatMap((node) => {
    const latencyMs = measuredLatency(node)
    return latencyMs === null ||
      (node as MeasuredMatchmakingNode & { udpProbeFresh?: boolean }).udpProbeFresh !== true
      ? []
      : [{ region: node.region, latencyMs }]
  })
  if (measurements.length === 0) return
  try {
    await fetch(`${API_BASE_URL}/auth/latency-observations`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ measurements }),
      signal: AbortSignal.timeout(2_500)
    })
  } catch {
    // Ping reporting is operational telemetry only. Never block region selection.
  }
}

export const getMatchmakingPreferences = async (): Promise<MatchmakingPreferences> => {
  try {
    const value: unknown = JSON.parse(await readFile(preferencesPath(), 'utf8'))
    if (!isObject(value)) throw new Error('Invalid preferences')
    return {
      selectedNodeId: typeof value.selectedNodeId === 'string' ? value.selectedNodeId : null,
      allowRegionExpansion:
        typeof value.allowRegionExpansion === 'boolean' ? value.allowRegionExpansion : true
    }
  } catch {
    return { selectedNodeId: null, allowRegionExpansion: true }
  }
}

export const saveMatchmakingPreferences = async (
  update: Partial<MatchmakingPreferences>
): Promise<MatchmakingPreferences> => {
  const preferences = { ...(await getMatchmakingPreferences()), ...update }
  const destination = preferencesPath()
  const temporary = `${destination}.tmp`
  await mkdir(dirname(destination), { recursive: true })
  await writeFile(temporary, `${JSON.stringify(preferences, null, 2)}\n`, { mode: 0o600 })
  await rename(temporary, destination)
  preferredServiceApi = null
  return preferences
}

export const getMatchmakingActivity = async (regions?: string[]): Promise<MatchmakingActivity> => {
  if (
    regions !== undefined &&
    (!Array.isArray(regions) ||
      regions.length > 16 ||
      regions.some((region) => typeof region !== 'string' || !/^[a-z0-9-]{1,32}$/.test(region)))
  )
    throw new Error('Invalid activity regions')
  const origin = await resolvePreferredMatchmakingApiUrl()
  const response = await fetch(
    `${origin}/stats/matchmaking-activity${regions?.length ? `?regions=${encodeURIComponent([...new Set(regions)].join(','))}` : ''}`,
    {
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store'
    }
  )
  if (!response.ok) throw new Error('Could not load matchmaking activity')
  return parseMatchmakingActivity(await response.json())
}

export const getOnlinePlayers = async (): Promise<number> => {
  const token = getSessionToken()
  if (!token) throw new Error('Sign in before loading online players')
  const response = await fetch(`${API_BASE_URL}/online-players`, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000)
  })
  const body: unknown = await response.json().catch(() => null)
  if (
    !response.ok ||
    !isObject(body) ||
    typeof body.onlinePlayers !== 'number' ||
    !Number.isInteger(body.onlinePlayers) ||
    body.onlinePlayers < 0
  ) {
    throw new Error('Could not load online player count')
  }
  return body.onlinePlayers
}

let discoveredNodeCache: { until: number; nodes: MatchmakingNode[] } | null = null
let discoveryInFlight: Promise<MatchmakingNode[]> | null = null

const discoverNodes = async (): Promise<MatchmakingNode[]> => {
  const fetchNodes = async (origin: string, timeoutMs: number): Promise<MatchmakingNode[]> => {
    const response = await fetch(`${origin}/nodes`, {
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs)
    })
    const body: unknown = await response.json().catch(() => null)
    if (
      !response.ok ||
      !isObject(body) ||
      !Array.isArray(body.nodes) ||
      !body.nodes.every(isNode)
    ) {
      throw new Error('The regional matchmaking service returned invalid nodes')
    }
    return body.nodes
  }
  let discoveredNodes: MatchmakingNode[]
  if (LOCAL_DEVELOPMENT) {
    discoveredNodes = await fetchNodes(API_BASE_URL, 10_000)
  } else {
    try {
      // Discovery must not require a round trip to Singapore first.
      discoveredNodes = await Promise.any(
        FALLBACK_NODE_DISCOVERY_ORIGINS.map((origin) => fetchNodes(origin, 5_000))
      )
    } catch {
      discoveredNodes = await fetchNodes(API_BASE_URL, 5_000)
    }
  }
  return LOCAL_DEVELOPMENT
    ? discoveredNodes.filter((node) => isLoopbackBackend(node.publicApiUrl))
    : discoveredNodes
}

let measuredNodeCache: { until: number; nodes: MatchmakingNode[] } | null = null

// The community the signed-in player belongs to. Its own server is the automatic default.
let communityCache: { token: string; until: number; communityId: string | null } | null = null
const playerCommunityId = async (token: string | null): Promise<string | null> => {
  if (!token) return null
  if (communityCache?.token === token && Date.now() < communityCache.until)
    return communityCache.communityId
  let communityId: string | null = null
  try {
    const response = await fetch(`${API_BASE_URL}/partners/communities?search=`, {
      headers: { authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(2_500)
    })
    const body: unknown = response.ok ? await response.json() : null
    if (
      isObject(body) &&
      typeof body.currentCommunityId === 'string' &&
      COMMUNITY_ID.test(body.currentCommunityId)
    )
      communityId = body.currentCommunityId
  } catch {
    // Membership only moves the default. Never block region selection on it.
    return communityCache?.token === token ? communityCache.communityId : null
  }
  communityCache = { token, until: Date.now() + 5 * 60_000, communityId }
  return communityId
}
/** Joining or leaving a community changes which server is the automatic default. */
export const invalidateMatchmakingCommunity = (): void => {
  communityCache = null
  measuredNodeCache = null
  preferredServiceApi = null
}
const registeredNodes = (): Promise<MatchmakingNode[]> => {
  if (discoveredNodeCache && Date.now() < discoveredNodeCache.until)
    return Promise.resolve(discoveredNodeCache.nodes)
  discoveryInFlight ??= discoverNodes()
    .then((nodes) => {
      if (nodes.length) discoveredNodeCache = { until: Date.now() + 15_000, nodes }
      return nodes
    })
    .finally(() => {
      discoveryInFlight = null
    })
  return discoveryInFlight
}

export const getMatchmakingNodes = async (measureLatency = true): Promise<MatchmakingNode[]> => {
  if (measureLatency && measuredNodeCache?.nodes.length && Date.now() < measuredNodeCache.until)
    return measuredNodeCache.nodes
  const token = getSessionToken()
  const nodes = markCommunityNodes(await registeredNodes(), await playerCommunityId(token))
  if (!measureLatency) return nodes
  const measuredNodes = await attachNodeLatencies(nodes)
  measuredNodeCache = { until: Date.now() + 15_000, nodes: measuredNodes }
  // A transient probe failure must not erase the player's saved region.
  if (token) void reportNodeLatencies(measuredNodes, token)
  return measuredNodes
}

export const selectMatchmakingApiUrl = async (
  nodes: MatchmakingNode[],
  selectedNodeId: string | null
): Promise<string | null> => {
  await loadRecentUdpPings()
  const selected = nodes.find((node) => node.id === selectedNodeId && isUsablePreference(node))
  if (selected) return selected.publicApiUrl

  const available = nodes.filter((node) => node.available)
  if (available.length === 0) return null

  // The player's own community server is the default whenever it is up, whatever its ping
  // and even when its ping could not be measured.
  const community = available
    .filter((node) => node.communityPreferred)
    .sort(
      (left, right) => (measuredLatency(left) ?? Infinity) - (measuredLatency(right) ?? Infinity)
    )[0]
  if (community) return community.publicApiUrl

  const alreadyMeasured = available
    .map((node) => ({ node, latency: measuredLatency(node) }))
    .filter(
      (measurement): measurement is { node: MatchmakingNode; latency: number } =>
        measurement.latency !== null
    )
    .sort((left, right) =>
      compareAutomaticNodes(left.node, left.latency, right.node, right.latency)
    )

  if (alreadyMeasured.length > 0) return alreadyMeasured[0].node.publicApiUrl

  const measurements = await Promise.all(
    available.map(async (node) => {
      const { latencyMs, fresh } = await probeNodeUdpLatency(node)
      return { node, latency: latencyMs, fresh }
    })
  )
  if (measurements.some((measurement) => measurement.fresh)) scheduleRecentUdpPingSave()

  return (
    measurements
      .filter(
        (measurement): measurement is { node: MatchmakingNode; latency: number; fresh: boolean } =>
          measurement.latency !== null
      )
      .sort((left, right) =>
        compareAutomaticNodes(left.node, left.latency, right.node, right.latency)
      )[0]?.node.publicApiUrl ?? null
  )
}

let lastWorkingServiceApi: string | null = null

const checkServiceEndpoint = async (origin: string): Promise<boolean> => {
  try {
    const response = await fetch(`${origin}/nodes`, {
      redirect: 'error',
      signal: AbortSignal.timeout(5_000)
    })
    const body: unknown = await response.json()
    return response.ok && isObject(body) && Array.isArray(body.nodes) && body.nodes.every(isNode)
  } catch {
    return false
  }
}

export const resolvePreferredMatchmakingApiUrl = async (failedOrigin?: string): Promise<string> => {
  let nodes: MatchmakingNode[] = []
  const preferences = await getMatchmakingPreferences()
  try {
    nodes = await getMatchmakingNodes()
    const selected = await selectMatchmakingApiUrl(nodes, preferences.selectedNodeId)
    if (
      selected &&
      selected !== failedOrigin &&
      (LOCAL_DEVELOPMENT || (await checkServiceEndpoint(selected)))
    ) {
      lastWorkingServiceApi = selected
      console.info('[RegionRouting] selected', { origin: selected, reason: 'regional-selection' })
      return selected
    }
    if (LOCAL_DEVELOPMENT) return API_BASE_URL
  } catch {
    if (LOCAL_DEVELOPMENT) return API_BASE_URL
  }

  const byLatency = nodes
    .filter((node) => node.available)
    .sort((a, b) => (measuredLatency(a) ?? Infinity) - (measuredLatency(b) ?? Infinity))
  const candidates = [
    ...new Set(
      [
        ...byLatency.map((node) => node.publicApiUrl),
        lastWorkingServiceApi,
        ...FALLBACK_NODE_DISCOVERY_ORIGINS
      ].filter((origin): origin is string => Boolean(origin))
    )
  ]
  // Probe the actual HTTPS service twice; UDP loss alone is not an outage.
  for (let attempt = 1; attempt <= 2; attempt++) {
    const healthy = await Promise.all(
      candidates.map((origin) => origin !== failedOrigin && checkServiceEndpoint(origin))
    )
    const recovered = candidates.find((_, index) => healthy[index])
    if (recovered) {
      lastWorkingServiceApi = recovered
      console.info('[RegionRouting] selected', {
        origin: recovered,
        reason: 'regional-recovery',
        attempt
      })
      return recovered
    }
  }
  if (failedOrigin && (await checkServiceEndpoint(failedOrigin))) return failedOrigin
  if (await checkServiceEndpoint(API_BASE_URL)) {
    console.warn('[RegionRouting] selected', {
      origin: API_BASE_URL,
      reason: 'last-resort-all-regional-checks-failed',
      attemptedOrigins: candidates
    })
    return API_BASE_URL
  }
  console.warn('[RegionRouting] no reachable service', { attemptedOrigins: candidates })
  throw new Error('Could not reach the regional matchmaking service')
}

export const toMatchmakingWsUrl = (apiUrl: string): string => {
  if (!isApiUrl(apiUrl)) throw new Error('Invalid regional matchmaking API URL')
  const url = new URL(apiUrl)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  url.pathname = '/matchmaking/ws'
  url.search = ''
  url.hash = ''
  return url.toString()
}

// Shared by pre-login verification, device checks and diagnostics. Discovery is public.
let preferredServiceApi: { until: number; pending: Promise<string> } | null = null
export const resolveServiceApiUrl = (): Promise<string> => {
  if (nativeHelperApiUrl) return Promise.resolve(nativeHelperApiUrl)
  if (!preferredServiceApi || Date.now() >= preferredServiceApi.until) {
    preferredServiceApi = {
      until: Date.now() + 60_000,
      pending: resolvePreferredMatchmakingApiUrl().catch((error: unknown) => {
        preferredServiceApi = null
        throw error
      })
    }
  }
  return preferredServiceApi.pending
}
