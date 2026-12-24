import { isStandaloneHandoffCommitted, isStandaloneLauncherRetained } from './game/standalone-session'
import { isChatAnnouncement } from '../shared/friends'
import { isQueueLeftReason } from '../shared/queue-left-reason'
import { matchNotificationCopy } from '../shared/match-notification-copy'
import { Notification } from 'electron'
import { isCs13ActiveForMatch, launchCs13Match, shutdownCs13Game } from './game/cs13-match-launcher'
import { noteHelperServerUpdate } from './anticheat/helper-verification-retry'
import { ANTI_CHEAT_CANCELLED_MESSAGE, ANTI_CHEAT_NOTICE_GRACE_MS } from '../shared/anti-cheat'
import { readyCheckRemainingMs } from '../shared/matchmaking-ready-time'
import { serverClockNow, syncServerClock } from '../shared/server-clock'
import type { WebContents } from 'electron'
import { app, BrowserWindow, clipboard } from 'electron'
import {
  isCs16RankedMode,
  isMatchmakingMode,
  isRankedBotSessionMode,
  MATCHMAKING_CHANNELS,
  manualConnectionCommand
} from '../shared/matchmaking'
import type {
  MatchmakingEvent,
  MatchmakingMode,
  MatchmakingServerMessage,
  QueuedPlayer,
  VoiceContext,
  VoiceIceServer,
  VoiceSignalType
} from '../shared/matchmaking'
import type {
  GlobalChatMessage,
  GlobalChatMessageDeleted,
  GlobalChatScope
} from '../shared/matchmaking'
import { clearSessionToken, getSessionToken, getSessionUsername } from './auth'
import { activateIcafeBranch } from './icafe-branch'
import { MATCHMAKING_WS_URL, LOCAL_DEVELOPMENT } from './config'
import { allowsVoiceTransport, isLoopbackBackend } from './backend-policy'
import { createAutomaticMatchReporter } from './automatic-match-report'
import { createAutomaticStorageReporter } from './automatic-storage-report'
import { reportDiagnosticIssue } from './diagnostic-logs'
import { matchmakingDiagnostics } from './matchmaking-diagnostics'
import { getMatchmakingNodes, resolvePreferredMatchmakingApiUrl, toMatchmakingWsUrl } from './matchmaking-regions'
import {
  closeCounterStrikeForMatch,
  shutdownManagedGame,
  isCounterStrikeActiveForMatch,
  launchCounterStrikeForMatch
} from './game/cs16-launcher'
import {
  canUseMatchFastDlFallback,
  isPreloadingMatchMap,
  clearMatchAssetPreload,
  releaseCatalogDownloads,
  startMatchAssetPreload,
  startSkinAssetSync,
  waitForMatchAssetPreload
} from './game/match-assets'
import { API_BASE_URL } from './config'
import { getParty } from './party'
import { discordPresence } from './discord-presence'
import { markPostGameUpdateCheckPending } from './updater'
type MatchConnection = Extract<MatchmakingServerMessage, { type: 'match_connect' }>

const RECONNECT_BASE_DELAY_MS = 1_000
const RECONNECT_MAX_DELAY_MS = 30_000
const CONNECTION_TIMEOUT_MS = 15_000
/** After an elevated restart: time for the restored roster to arrive before the launch continues. */
const ADMIN_RETRY_LAUNCH_DELAY_MS = 1_500
const MATCH_ASSET_FASTDL_WAIT_MS = 20_000
const PING_INTERVAL_MS = 20_000
const PONG_TIMEOUT_MS = 10_000
const MATCH_ATTENTION_DURATION_MS = 1_500
const MATCH_END_ATTENTION_DURATION_MS = 5_000
const FFA_ANTHEM_GRACE_MS = 12_000
const MATCH_RESULT_GRACE_PERIOD_MS = 10_000

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const isGlobalChatLanguage = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(value) && value.length <= 35
const isGlobalChatScope = (value: unknown): value is GlobalChatScope =>
  value === 'global' || value === 'language'
const hasValidGlobalChatRoom = (value: Record<string, unknown>): boolean =>
  value.scope === 'global'
    ? value.language === undefined
    : value.scope === 'language' && isGlobalChatLanguage(value.language)

const isMapId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9_]{1,64}$/.test(value)
const isMapIds = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= 32 &&
  value.every(isMapId) &&
  new Set(value).size === value.length

const isPreferredRegion = (value: unknown): value is string | null | undefined =>
  value === null ||
  value === undefined ||
  (typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,31}$/.test(value))

const isEligibleRegions = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.length <= 32 &&
  value.every((region) => isPreferredRegion(region) && typeof region === 'string') &&
  new Set(value).size === value.length

const isOptionalTimestamp = (value: unknown): value is string | undefined =>
  value === undefined || (typeof value === 'string' && Number.isFinite(Date.parse(value)))

const isOptionalSearchStage = (value: unknown): boolean =>
  value === undefined || value === 'LOCAL' || value === 'EXPANDED' || value === 'BOT_FILL'

const isHttpUrl = (value: unknown): value is string => {
  if (typeof value !== 'string') return false
  try {
    const url = new URL(value)
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password
  } catch {
    return false
  }
}

const isPlayer = (value: unknown): value is QueuedPlayer => {
  if (typeof value !== 'object' || value === null) return false
  const player = value as Record<string, unknown>
  return (
    typeof player.id === 'string' &&
    typeof player.username === 'string' &&
    typeof player.mmr === 'number'
  )
}

const isVoiceContext = (value: unknown): value is VoiceContext => {
  if (typeof value !== 'object' || value === null) return false
  const context = value as Record<string, unknown>
  return (
    (context.kind === 'party' || context.kind === 'match' || context.kind === 'partner') &&
    typeof context.id === 'string' &&
    context.id.length >= 1 &&
    context.id.length <= 80
  )
}

const isVoicePeer = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false
  const peer = value as Record<string, unknown>
  return (
    typeof peer.id === 'string' &&
    typeof peer.username === 'string' &&
    (peer.team === undefined || typeof peer.team === 'boolean') &&
    (peer.party === undefined || typeof peer.party === 'boolean')
  )
}

const isVoiceIceServer = (value: unknown): value is VoiceIceServer => {
  if (typeof value !== 'object' || value === null) return false
  const server = value as Record<string, unknown>
  const isIceUrl = (url: unknown): url is string =>
    typeof url === 'string' &&
    url.length >= 1 &&
    url.length <= 512 &&
    /^(stun|turn|turns):/.test(url)
  const urlsAreValid =
    isIceUrl(server.urls) ||
    (Array.isArray(server.urls) &&
      server.urls.length >= 1 &&
      server.urls.length <= 4 &&
      server.urls.every(isIceUrl))
  return (
    urlsAreValid &&
    (server.username === undefined ||
      (typeof server.username === 'string' && server.username.length <= 256)) &&
    (server.credential === undefined ||
      (typeof server.credential === 'string' && server.credential.length <= 512))
  )
}

const isVoiceSignalType = (value: unknown): value is VoiceSignalType =>
  value === 'offer' || value === 'answer' || value === 'ice'

const isTeams = (value: unknown): value is { teamA: QueuedPlayer[]; teamB: QueuedPlayer[] } => {
  if (typeof value !== 'object' || value === null) return false
  const teams = value as Record<string, unknown>
  return (
    Array.isArray(teams.teamA) &&
    teams.teamA.every(isPlayer) &&
    Array.isArray(teams.teamB) &&
    teams.teamB.every(isPlayer)
  )
}

const isMatchPlayerStats = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false
  const player = value as Record<string, unknown>
  return (
    typeof player.id === 'string' &&
    typeof player.username === 'string' &&
    (player.isBot === undefined || typeof player.isBot === 'boolean') &&
    typeof player.kills === 'number' &&
    typeof player.deaths === 'number' &&
    typeof player.assists === 'number' &&
    Number.isInteger(player.mmrBefore) &&
    Number.isInteger(player.mmrAfter) &&
    Number.isInteger(player.mmrChange)
  )
}

const isProfileXpAward = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false
  const award = value as Record<string, unknown>
  const integerInRange = (key: string, min: number, max: number): boolean =>
    Number.isInteger(award[key]) && (award[key] as number) >= min && (award[key] as number) <= max
  return (
    integerInRange('xpBefore', 0, 156_000) &&
    integerInRange('xpAfter', 0, 156_000) &&
    integerInRange('xpEarned', 0, 1_000) &&
    integerInRange('levelBefore', 1, 40) &&
    integerInRange('levelAfter', 1, 40) &&
    integerInRange('xpIntoLevelBefore', 0, 6_700) &&
    integerInRange('xpIntoLevelAfter', 0, 6_700) &&
    integerInRange('xpForNextLevel', 1_300, 6_700) &&
    typeof award.titleBefore === 'string' &&
    award.titleBefore.length <= 64 &&
    typeof award.titleAfter === 'string' &&
    award.titleAfter.length <= 64 &&
    award.xpAfter === (award.xpBefore as number) + (award.xpEarned as number) &&
    (award.levelAfter as number) >= (award.levelBefore as number)
  )
}

const isGlobalChatMessage = (value: unknown): value is GlobalChatMessage => {
  if (typeof value !== 'object' || value === null) return false
  const message = value as Record<string, unknown>
  return (
    message.type === 'global_chat_message' &&
    typeof message.id === 'string' &&
    isGlobalChatScope(message.scope) &&
    hasValidGlobalChatRoom(message) &&
    typeof message.message === 'string' &&
    message.message.length >= 1 &&
    message.message.length <= 300 &&
    typeof message.sentAt === 'string' &&
    typeof message.sender === 'object' &&
    message.sender !== null &&
    typeof (message.sender as Record<string, unknown>).id === 'string' &&
    typeof (message.sender as Record<string, unknown>).username === 'string'
  )
}

const isFriendChatMessage = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false
  const message = value as Record<string, unknown>
  return (
    typeof message.id === 'string' &&
    typeof message.recipientPlayerId === 'string' &&
    typeof message.message === 'string' &&
    message.message.length >= 1 &&
    message.message.length <= 300 &&
    typeof message.sentAt === 'string' &&
    typeof message.sender === 'object' &&
    message.sender !== null &&
    typeof (message.sender as Record<string, unknown>).id === 'string' &&
    typeof (message.sender as Record<string, unknown>).username === 'string'
  )
}

const isGlobalChatMessageDeleted = (value: unknown): value is GlobalChatMessageDeleted => {
  if (typeof value !== 'object' || value === null) return false
  const message = value as Record<string, unknown>
  return (
    message.type === 'global_chat_message_deleted' &&
    typeof message.id === 'string' &&
    isGlobalChatScope(message.scope) &&
    hasValidGlobalChatRoom(message)
  )
}

const partyNotificationCodes = new Set([
  'MEMBER_CONNECTED',
  'MEMBER_DISCONNECTED',
  'MEMBER_RECONNECTED',
  'MEMBER_JOINED',
  'MEMBER_LEFT',
  'MEMBER_INACTIVE',
  'PARTY_DISBANDED',
  'INVITATION_SENT',
  'INVITATION_DECLINED',
  'QUEUE_JOINED',
  'QUEUE_LEFT',
  'MATCH_FOUND',
  'MATCH_READY',
  'MATCH_COUNTDOWN',
  'MATCH_SERVER',
  'MATCH_CANCELLED'
])

const isServerMessage = (value: unknown, endpoint: string): value is MatchmakingServerMessage => {
  if (typeof value !== 'object' || value === null || !('type' in value)) return false
  const message = value as Record<string, unknown>
  if (message.whileQueued !== undefined && typeof message.whileQueued !== 'boolean') return false

  switch (message.type) {
    case 'connected':
      return message.authenticated === false
    case 'server_restarting':
      return (
        typeof message.message === 'string' &&
        typeof message.restartInMs === 'number' &&
        Number.isInteger(message.restartInMs) &&
        message.restartInMs >= 0 &&
        typeof message.retryAfterMs === 'number' &&
        Number.isInteger(message.retryAfterMs) &&
        message.retryAfterMs >= 0
      )
    case 'authenticated':
      return (
        isPlayer(message.player) &&
        (message.serverNow === undefined || typeof message.serverNow === 'string')
      )
    case 'voice_session':
      return (
        isVoiceContext(message.context) &&
        Array.isArray(message.peers) &&
        message.peers.length <= 19 &&
        message.peers.every(isVoicePeer) &&
        Array.isArray(message.iceServers) &&
        message.iceServers.every(isVoiceIceServer) &&
        allowsVoiceTransport(message.iceTransportPolicy, message.iceServers.length, endpoint)
      )
    case 'voice_peer_joined':
      return isVoiceContext(message.context) && isVoicePeer(message.peer)
    case 'voice_peer_left':
      return isVoiceContext(message.context) && typeof message.playerId === 'string'
    case 'voice_signal':
      return (
        isVoiceContext(message.context) &&
        typeof message.fromPlayerId === 'string' &&
        isVoiceSignalType(message.signalType) &&
        typeof message.signal === 'string' &&
        message.signal.length >= 1 &&
        message.signal.length <= 24_000
      )
    case 'queue_joined':
      return (
        (message.requeuedFromMatchId === undefined ||
          (typeof message.requeuedFromMatchId === 'string' &&
            message.requeuedFromMatchId.length > 0 &&
            message.requeuedFromMatchId.length <= 128)) &&
        isMatchmakingMode(message.mode) &&
        isMapIds(message.mapIds) &&
        typeof message.region === 'string' &&
        typeof message.allowRegionExpansion === 'boolean' &&
        isOptionalTimestamp(message.queuedAt) &&
        isOptionalTimestamp(message.autoFillAt) &&
        isOptionalTimestamp(message.botFillOptInAvailableAt) &&
        (message.botFillOptIn === undefined || typeof message.botFillOptIn === 'boolean') &&
        (message.preferHumans === undefined || typeof message.preferHumans === 'boolean') &&
        isOptionalSearchStage(message.searchStage)
      )
    case 'queue_left':
      return (
        isMatchmakingMode(message.mode) &&
        isMapIds(message.mapIds) &&
        (message.reason === undefined || isQueueLeftReason(message.reason)) &&
        (message.queueEntryId === undefined ||
          (typeof message.queueEntryId === 'string' &&
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
              message.queueEntryId
            )))
      )
    case 'queue_status':
      return (
        isMatchmakingMode(message.mode) &&
        isMapIds(message.mapIds) &&
        typeof message.queuedPlayers === 'number' &&
        (message.onlinePlayers === undefined ||
          (typeof message.onlinePlayers === 'number' &&
            Number.isInteger(message.onlinePlayers) &&
            message.onlinePlayers >= 0)) &&
        typeof message.playersRequired === 'number' &&
        typeof message.position === 'number' &&
        typeof message.region === 'string' &&
        typeof message.allowRegionExpansion === 'boolean' &&
        isOptionalTimestamp(message.queuedAt) &&
        isOptionalTimestamp(message.autoFillAt) &&
        isOptionalTimestamp(message.botFillOptInAvailableAt) &&
        (message.botFillOptIn === undefined || typeof message.botFillOptIn === 'boolean') &&
        (message.preferHumans === undefined || typeof message.preferHumans === 'boolean') &&
        isOptionalSearchStage(message.searchStage)
      )
    case 'party_invitation_received':
    case 'party_updated':
    case 'party_disbanded':
    case 'friend_request_received':
    case 'friends_updated':
      return true
    case 'skin_gift_available':
      return typeof message.giftId === 'string' && uuidPattern.test(message.giftId)
    case 'chat_announcement':
      return isChatAnnouncement(message.announcement)
    case 'friend_chat_message':
      return isFriendChatMessage(message.message)
    case 'party_presence_ping':
      return (
        typeof message.nonce === 'string' && message.nonce.length > 0 && message.nonce.length <= 64
      )
    case 'party_chat_message':
      return (
        typeof message.id === 'string' &&
        typeof message.partyId === 'string' &&
        typeof message.message === 'string' &&
        typeof message.sentAt === 'string' &&
        typeof message.sender === 'object' &&
        message.sender !== null &&
        typeof (message.sender as Record<string, unknown>).id === 'string' &&
        typeof (message.sender as Record<string, unknown>).username === 'string'
      )
    case 'party_chat_notification':
      return (
        typeof message.id === 'string' &&
        typeof message.partyId === 'string' &&
        typeof message.code === 'string' &&
        partyNotificationCodes.has(message.code) &&
        typeof message.message === 'string' &&
        typeof message.sentAt === 'string'
      )
    case 'global_chat_message':
      return isGlobalChatMessage(message)
    case 'global_chat_message_deleted':
      return isGlobalChatMessageDeleted(message)
    case 'global_chat_history':
      return (
        isGlobalChatScope(message.scope) &&
        hasValidGlobalChatRoom(message) &&
        Array.isArray(message.messages) &&
        message.messages.length <= 100 &&
        message.messages.every(isGlobalChatMessage) &&
        message.messages.every(
          (entry) =>
            entry.scope === message.scope &&
            (message.scope === 'global' || entry.language === message.language)
        )
      )
    case 'match_found':
    case 'match_roster': {
      if (
        (message.warmupPhase !== undefined &&
          !['WARMUP', 'STARTING', 'LIVE'].includes(String(message.warmupPhase))) ||
        (message.type === 'match_roster' &&
          message.dropIn !== undefined &&
          typeof message.dropIn !== 'boolean') ||
        (message.type === 'match_roster' &&
          message.readyCommand !== undefined &&
          !/^\/[a-z][a-z0-9_]{0,19}$/.test(String(message.readyCommand))) ||
        (message.ratingMultiplier !== undefined &&
          message.ratingMultiplier !== 0.5 &&
          message.ratingMultiplier !== 1) ||
        typeof message.matchId !== 'string' ||
        !isMatchmakingMode(message.mode) ||
        !isMapId(message.mapId) ||
        typeof message.region !== 'string' ||
        !isHttpUrl(message.hostApiUrl) ||
        typeof message.teams !== 'object' ||
        message.teams === null
      ) {
        return false
      }
      const teams = message.teams as Record<string, unknown>
      return (
        Array.isArray(teams.teamA) &&
        teams.teamA.every(isPlayer) &&
        Array.isArray(teams.teamB) &&
        teams.teamB.every(isPlayer)
      )
    }
    case 'match_ready_check':
      return (
        typeof message.matchId === 'string' &&
        typeof message.deadline === 'string' &&
        (message.declineAvailableAt === undefined ||
          typeof message.declineAvailableAt === 'string') &&
        (message.serverNow === undefined || typeof message.serverNow === 'string') &&
        Array.isArray(message.acceptedPlayerIds) &&
        message.acceptedPlayerIds.every((id) => typeof id === 'string') &&
        typeof message.playersRequired === 'number' &&
        (message.autoAcceptPlayerIds === undefined ||
          (Array.isArray(message.autoAcceptPlayerIds) &&
            message.autoAcceptPlayerIds.every((id) => typeof id === 'string')))
      )
    case 'match_ready_updated':
      return (
        typeof message.matchId === 'string' &&
        Array.isArray(message.acceptedPlayerIds) &&
        message.acceptedPlayerIds.every((id) => typeof id === 'string') &&
        typeof message.playersRequired === 'number'
      )
    case 'match_countdown':
      return typeof message.matchId === 'string' && typeof message.secondsRemaining === 'number'
    case 'match_server_starting':
      return typeof message.matchId === 'string'
    case 'match_connect':
      return (
        typeof message.matchId === 'string' &&
        typeof message.host === 'string' &&
        message.host.length > 0 &&
        typeof message.port === 'number' &&
        Number.isInteger(message.port) &&
        message.port >= 1 &&
        message.port <= 65535 &&
        typeof message.password === 'string' &&
        typeof message.joinToken === 'string' &&
        /^[A-Za-z0-9_-]{32,64}$/.test(message.joinToken)
      )
    case 'match_cancelled':
      return (
        (message.serverCrashed === undefined || typeof message.serverCrashed === 'boolean') &&
        (message.pCashRefunded === undefined ||
          (Number.isSafeInteger(message.pCashRefunded) &&
            Number(message.pCashRefunded) >= 0 &&
            Number(message.pCashRefunded) <= 1000000)) &&
        (message.connectionFailed === undefined || typeof message.connectionFailed === 'boolean') &&
        (message.readyCheckFailed === undefined || typeof message.readyCheckFailed === 'boolean') &&
        typeof message.matchId === 'string' &&
        typeof message.reason === 'string' &&
        [
          'PLAYER_DECLINED',
          'PLAYER_NOT_READY',
          'SERVER_START_FAILED',
          'PLAYER_DID_NOT_CONNECT',
          'CUSTOM_ROOM_EMPTY'
        ].includes(message.reason) &&
        typeof message.message === 'string'
      )
    case 'match_finished':
      return (
        (message.isCustomRoom === undefined || typeof message.isCustomRoom === 'boolean') &&
        typeof message.matchId === 'string' &&
        isMatchmakingMode(message.mode) &&
        isMapId(message.mapId) &&
        isTeams(message.teams) &&
        (message.winner === 1 || message.winner === 2) &&
        (message.afkForfeits === undefined || (Array.isArray(message.afkForfeits) && message.afkForfeits.length <= 128 && message.afkForfeits.every(id => typeof id === 'string'))) &&
        (message.mode !== 'ffa' || typeof message.winnerPlayerId === 'string') &&
        (message.winnerPlayerId === undefined || typeof message.winnerPlayerId === 'string') &&
        typeof message.teamAScore === 'number' &&
        typeof message.teamBScore === 'number' &&
        Array.isArray(message.players) &&
        message.players.every(isMatchPlayerStats) &&
        (message.profileXp === undefined || isProfileXpAward(message.profileXp))
      )
    case 'game_process_exited':
      return (
        typeof message.matchId === 'string' &&
        (typeof message.code === 'number' || message.code === null) &&
        (typeof message.signal === 'string' || message.signal === null)
      )
    case 'error':
      return typeof message.code === 'string' && typeof message.message === 'string'
    case 'pong':
      return message.serverNow === undefined || typeof message.serverNow === 'string'
    default:
      return false
  }
}

class MatchmakingConnection {
  private readonly reportConnectionFailure = createAutomaticMatchReporter(reportDiagnosticIssue)
  private readonly reportStorageFailure = createAutomaticStorageReporter(
    reportDiagnosticIssue,
    getSessionToken
  )
  private socket: WebSocket | null = null
  private warmupSuppressed = false
  private warmupSocket: WebSocket | null = null
  private warmupMatchId: string | null = null
  private resumableWarmupMatchId: string | null = null
  private warmupApiUrl: string | null = null
  private warmupConnectingMatchId: string | null = null
  private readonly warmupMatchIds = new Set<string>()
  private readonly warmupPreloadRequests = new Set<string>()
  private warmupAssetFailureMatchId: string | null = null
  private warmupLaunch: Promise<void> = Promise.resolve()
  private warmupCleanup: Promise<void> = Promise.resolve()

  joinWarmup(mode: unknown, selection: unknown): Promise<void> {
    const mapIds: unknown[] = Array.isArray(selection) ? selection : [selection]
    if (
      !isMatchmakingMode(mode) ||
      mapIds.length < 1 ||
      mapIds.length > 32 ||
      new Set(mapIds).size !== mapIds.length ||
      !mapIds.every((id) => typeof id === 'string' && /^[a-z0-9_]{1,64}$/.test(id))
    )
      throw new Error('Invalid warmup selection')
    if (!isCs16RankedMode(this.desiredMode) || this.warmupMatchId)
      throw new Error('Warmup is unavailable')
    return this.warmupCleanup.then(() => {
      if (!isCs16RankedMode(this.desiredMode) || this.warmupMatchId)
        throw new Error('Warmup is unavailable')
      this.warmupSuppressed = false
      // MR8 keeps its server reservation after process-exit cleanup. An explicit
      // retry may receive that same match ID rather than a newly created one.
      if (
        isRankedBotSessionMode(mode, this.desiredMode) &&
        this.resumableWarmupMatchId &&
        !this.finishedMatchIds.has(this.resumableWarmupMatchId)
      )
        this.cancelledMatchIds.delete(this.resumableWarmupMatchId)
      this.warmupSocket = this.socket
      this.send({ type: 'join_warmup', mode, mapIds })
    })
  }

  leaveWarmup(reason = 'requested'): Promise<void> {
    this.warmupSuppressed = true
    const matchId = this.warmupMatchId
    const socket = this.warmupSocket
    if (matchId) console.info('[QueueWarmup] leaving session', { matchId, reason })
    this.warmupMatchId = null
    this.warmupConnectingMatchId = null
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'leave_warmup' }))
    if (!matchId) {
      if (socket && socket !== this.socket) socket.close()
      this.warmupSocket = null
      return this.warmupCleanup
    }
    this.cancelledMatchIds.add(matchId)
    this.warmupPreloadRequests.delete(matchId)
    clearMatchAssetPreload(matchId)
    this.warmupCleanup = this.warmupCleanup.then(async () => {
      await this.warmupLaunch
      if (this.cs13Matches.has(matchId)) await shutdownCs13Game(matchId)
      else if (isCounterStrikeActiveForMatch(matchId)) await shutdownManagedGame()
      this.notify({
        type: 'game_process_exited',
        matchId,
        code: null,
        signal: null,
        whileQueued: true
      })
      if (socket && socket !== this.socket) socket.close()
      if (this.warmupSocket === socket) this.warmupSocket = null
    })
    return this.warmupCleanup
  }

  private handleWarmup(message: MatchmakingServerMessage, socket: WebSocket): void {
    if (message.type === 'match_found' || message.type === 'match_roster') {
      if (this.warmupSuppressed || (this.freshProcess && !this.desiredMode)) {
        this.traceDiagnostic('auto_launch_skipped', {
          type: 'game_process_decision',
          matchId: message.matchId,
          reason: this.warmupSuppressed ? 'WARMUP_SUPPRESSED' : 'RESTORED_WARMUP_REQUIRES_JOIN'
        })
        socket.send(JSON.stringify({ type: 'leave_warmup' }))
        return
      }
      this.warmupMatchIds.add(message.matchId)
      if (isRankedBotSessionMode(message.mode, this.desiredMode))
        this.resumableWarmupMatchId = message.matchId
      this.warmupMatchId = message.matchId
      this.warmupSocket = socket
      this.warmupApiUrl = message.hostApiUrl
      if (message.mode === 'cs13_3v3' || message.mode === 'cs13_1v1')
        this.cs13Matches.add(message.matchId)
      if (!this.warmupPreloadRequests.has(message.matchId)) {
        this.warmupPreloadRequests.add(message.matchId)
        this.warmupAssetFailureMatchId = null
        void startMatchAssetPreload(
          message.matchId,
          message.hostApiUrl,
          (progress) =>
            this.notify({
              type: 'match_assets_progress',
              matchId: message.matchId,
              ...progress,
              whileQueued: true
            }),
          message.mode === 'cs13_3v3' || message.mode === 'cs13_1v1' ? 'cs13' : 'cs16'
        ).catch((error) => {
          // Leaving warmup (including a ranked handoff) cancels its preload.
          // That expected abort must not turn the next launcher state into an error.
          if (this.warmupMatchId !== message.matchId || this.cancelledMatchIds.has(message.matchId))
            return
          this.warmupPreloadRequests.delete(message.matchId)
          this.warmupAssetFailureMatchId = message.matchId
          console.warn('[QueueWarmup] assets failed', error)
          this.notify({
            type: 'error',
            code: 'WARMUP_FAILED',
            message: 'Could not prepare warmup assets.',
            whileQueued: true
          })
        })
      }
    } else if (message.type === 'match_connect') {
      if (this.warmupMatchId !== message.matchId) {
        this.traceDiagnostic('auto_launch_skipped', {
          type: 'game_process_decision',
          matchId: message.matchId,
          reason: 'WARMUP_NOT_SELECTED'
        })
        return
      }
      if (this.warmupConnectingMatchId === message.matchId) {
        this.traceDiagnostic('auto_launch_skipped', {
          type: 'game_process_decision',
          matchId: message.matchId,
          reason: 'WARMUP_ALREADY_CONNECTING'
        })
        this.notify({ ...message, whileQueued: true })
        return
      }
      this.warmupConnectingMatchId = message.matchId
      const apiUrl = this.warmupApiUrl ?? this.activeApiUrl ?? API_BASE_URL
      this.warmupLaunch = this.warmupLaunch
        .then(async () => {
          await waitForMatchAssetPreload(message.matchId)
          if (this.warmupMatchId !== message.matchId) return
          if (this.cs13Matches.has(message.matchId)) {
            await launchCs13Match(
              message,
              (code, signal) => this.handleGameProcessExit(message.matchId, code, signal),
              () => this.warmupMatchId === message.matchId,
              apiUrl,
              (active, channel) => this.notifyLocalVoicePtt(message.matchId, active, channel)
            )
          } else {
            await launchCounterStrikeForMatch({
              ...message,
              isCurrent: () => this.warmupMatchId === message.matchId,
              apiUrl,
              onVoicePtt: (active, channel) =>
                this.notifyLocalVoicePtt(message.matchId, active, channel),
              onExit: ({ code, signal }) =>
                this.handleGameProcessExit(message.matchId, code, signal)
            })
          }
          if (this.warmupMatchId === message.matchId) this.yieldLauncherToGame()
        })
        .catch((error) => {
          if (this.warmupConnectingMatchId === message.matchId) this.warmupConnectingMatchId = null
          if (this.warmupMatchId !== message.matchId || this.cancelledMatchIds.has(message.matchId))
            return
          if (this.warmupAssetFailureMatchId === message.matchId) return
          console.warn('[QueueWarmup] launch failed', error)
          void this.reportStorageFailure({ matchId: message.matchId, error, apiUrl })
          this.notify({
            type: 'error',
            code: 'WARMUP_FAILED',
            message:
              error instanceof Error &&
              (error.message === 'match.launch.closeFailed' ||
                error.message === 'match.launch.alreadyRunning' ||
                error.message === 'match.launch.adminRequired' ||
                error.message === 'match.launch.adminCancelled' ||
                error.message === 'match.launch.adminFailed' ||
                error.message === 'match.launch.adminRestarting')
                ? error.message
                : 'Could not launch the warmup.',
            whileQueued: true
          })
          // The server repeats match_connect until admission. A failed local
          // preparation must require an explicit retry, not reopen Steam on
          // every heartbeat. Do not await cleanup here: it awaits this launch.
          void this.leaveWarmup('launch-failed').catch((cleanupError) =>
            console.warn('[QueueWarmup] cleanup failed', cleanupError)
          )
        })
    } else if (message.type === 'match_cancelled' || message.type === 'match_finished') {
      console.info('[QueueWarmup] server ended session', {
        matchId: message.matchId,
        event: message.type,
        ...(message.type === 'match_cancelled' ? { reason: message.reason } : {})
      })
      if (message.type === 'match_finished' && this.resumableWarmupMatchId === message.matchId)
        this.resumableWarmupMatchId = null
      const finishWarmup = () => {
        if (this.warmupMatchId !== message.matchId) return
        void this.leaveWarmup('server-ended').catch((error) =>
          console.warn('[QueueWarmup] cleanup failed', error)
        )
      }
      const playAnthem = message.type === 'match_finished' && message.mode === 'ffa'
      if (playAnthem) setTimeout(finishWarmup, FFA_ANTHEM_GRACE_MS)
      else finishWarmup()
      if (
        message.type === 'match_finished' &&
        !playAnthem && (message.publicFfa || isRankedBotSessionMode(message.mode, this.desiredMode))
      )
        this.focusLauncher(true, MATCH_END_ATTENTION_DURATION_MS)
    }
    this.notify({ ...message, whileQueued: true })
  }

  private socketOpening = false
  private renderer: WebContents | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private pingTimer: ReturnType<typeof setInterval> | null = null
  private pongTimer: ReturnType<typeof setTimeout> | null = null
  private nextQueueLatencyProbeAt = 0
  private desiredMode: MatchmakingMode | null = null
  private readonly ffaMatchIds = new Set<string>()
  private readonly cs13Matches = new Set<string>()
  private closeGameForMatch(matchId: string): void {
    if (this.cs13Matches.has(matchId))
      void shutdownCs13Game(matchId).catch((error) =>
        console.error('[CS13] Match cleanup failed', error)
      )
    else closeCounterStrikeForMatch(matchId)
  }
  private desiredMapIds: string[] = []
  private desiredAllowRegionExpansion = true
  private desiredPreferredRegion: string | null = null
  private desiredEligibleRegions: string[] = []
  private desiredWithBots = false
  private globalChatLanguage = 'en'
  private activeApiUrl: string | null = null
  private hostApiUrl: string | null = null
  private reconnectAttempt = 0
  private restartReconnectAtMs = 0
  private seenMatchEvents = new Set<string>()
  private cancelledMatchIds = new Set<string>()
  private fastDlMatchIds = new Set<string>()
  private finishedMatchIds = new Set<string>()
  private manuallyDisconnected = false
  private freshProcess = true
  /** True until used: this process was reopened elevated to retry a game launch. */
  // The tests run this class where the process has no argument list.
  private adminRetryPending = (process.argv as string[] | undefined)?.includes('--admin-game-retry') === true
  private checkedRecoveryOwner: string | null = null
  private authenticated = false
  private authenticatedPlayer: QueuedPlayer | null = null
  private recoveryStatusPending = false
  private lastConnection: MatchConnection | null = null
  private readonly leftFfaMatchIds = new Set<string>()
  // Warmups this player declined, missed or failed to join. The server may offer the
  // same match again on the next queue, so that queue forgets their cancellation.
  private readonly leftWarmupMatchIds = new Set<string>()
  private manualConnectionMatchId: string | null = null
  private matchEndTimers = new Map<string, ReturnType<typeof setTimeout>>()
  private matchAttentionTimer: ReturnType<typeof setTimeout> | null = null
  private matchAttentionWindow: BrowserWindow | null = null
  private restoreMatchWindowTopmost = false

  constructor() {
    matchmakingDiagnostics.setSnapshot(() => this.diagnosticSnapshot())
  }

  private diagnosticSnapshot(): Record<string, unknown> {
    return {
      authenticated: this.authenticated,
      socketState: this.socket?.readyState ?? null,
      socketOpening: this.socketOpening,
      reconnectAttempt: this.reconnectAttempt,
      recoveryStatusPending: this.recoveryStatusPending,
      activeApiUrl: this.activeApiUrl,
      hostApiUrl: this.hostApiUrl,
      matchId: this.lastConnection?.matchId ?? null,
      hasConnection: this.lastConnection !== null,
      clockOffsetMs: serverClockNow() - Date.now(),
      rendererAvailable: Boolean(this.renderer && !this.renderer.isDestroyed())
    }
  }

  private traceDiagnostic(stage: string, event: object): void {
    matchmakingDiagnostics.setOwner(getSessionUsername())
    matchmakingDiagnostics.record(stage, { ...this.diagnosticSnapshot(), ...event })
  }

  getQueuedMode(): MatchmakingMode | null {
    return this.desiredMode
  }

  isQueued(): boolean {
    return this.desiredMode !== null
  }

  private readyAlertKey: string | null = null
  private readyNotice: Notification | null = null
  private showReadyNotification(matchId: string, deadline: string): void {
    const key = `${matchId}:${deadline}`
    if (this.readyAlertKey === key || Date.parse(deadline) <= serverClockNow()) return
    this.readyAlertKey = key
    // Linux notification-service discovery/show can synchronously stall Electron
    // on an unavailable D-Bus service. Avoid this suspected XFCE stall; timers cannot isolate
    // that native call. Use launcher activation/taskbar attention on Linux.
    if (process.platform === 'linux') return
    if (!Notification.isSupported()) return
    try {
      const copy = matchNotificationCopy(this.globalChatLanguage, app.getName())
      const notice = new Notification({ title: copy.title, body: copy.body, timeoutType: 'never' })
      this.readyNotice?.close()
      this.readyNotice = notice
      notice.on('click', () => this.focusLauncher(true))
      notice.show()
      const timer = setTimeout(
        () => notice.close(),
        Math.min(900_000, Math.max(0, Date.parse(deadline) - serverClockNow()))
      )
      timer.unref()
    } catch (error) {
      console.warn('[Matchmaking] native match notification failed', error)
    }
  }

  isBusyForPartnerServer(): boolean {
    if (
      isCs16RankedMode(this.desiredMode) &&
      !this.warmupMatchId &&
      !this.manualConnectionMatchId &&
      !this.recoveryStatusPending
    )
      return false
    return this.isBusyForDemo()
  }

  isBusyForDemo(): boolean {
    return Boolean(
      this.desiredMode ||
      this.recoveryStatusPending ||
      (this.lastConnection &&
        !this.finishedMatchIds.has(this.lastConnection.matchId) &&
        !this.cancelledMatchIds.has(this.lastConnection.matchId))
    )
  }

  getActiveApiUrl(): string | null {
    return this.activeApiUrl ?? this.hostApiUrl
  }

  switchApiUrl(apiUrl: string): void {
    if (this.getActiveApiUrl() === apiUrl) return
    const previous = this.socket
    this.socket = null
    this.authenticated = false
    this.activeApiUrl = null
    this.hostApiUrl = apiUrl
    this.reconnectAttempt = 0
    this.stopPing()
    previous?.close()
    if (this.renderer && !this.renderer.isDestroyed()) this.openSocket(false, apiUrl, true)
  }

  connect(renderer: WebContents): void {
    this.renderer = renderer
    this.manuallyDisconnected = false
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null

    if (
      this.socket?.readyState === WebSocket.OPEN &&
      this.authenticated &&
      this.authenticatedPlayer
    ) {
      const websocketUrl = this.activeApiUrl
        ? toMatchmakingWsUrl(this.activeApiUrl)
        : MATCHMAKING_WS_URL
      this.notify({
        type: 'connection_endpoint',
        apiUrl: this.activeApiUrl,
        websocketUrl
      })
      this.notify({
        type: 'authenticated',
        player: this.authenticatedPlayer,
        serverNow: new Date(serverClockNow()).toISOString()
      })
      this.send({ type: 'get_queue_status' })
      return
    }

    if (this.socket?.readyState === WebSocket.CONNECTING) return

    if (this.socket?.readyState === WebSocket.OPEN) {
      const staleSocket = this.socket
      this.socket = null
      this.authenticated = false
      this.stopPing()
      staleSocket.close()
    }

    this.openSocket(false)
  }

  disconnect(): void {
    this.checkedRecoveryOwner = null
    void this.leaveWarmup().catch((error) => console.warn('[QueueWarmup] cleanup failed', error))
    this.readyNotice?.close()
    this.readyNotice = null
    this.manuallyDisconnected = true
    this.authenticated = false
    this.authenticatedPlayer = null
    this.recoveryStatusPending = false
    this.desiredMode = null
    this.desiredMapIds = []
    this.desiredPreferredRegion = null
    this.lastConnection = null
    this.manualConnectionMatchId = null
    this.activeApiUrl = null
    this.hostApiUrl = null
    this.reconnectAttempt = 0
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.stopPing()
    this.socket?.close()
    this.socket = null
    this.renderer = null
  }

  shutdown(leaveQueue = false): void {
    if (!isStandaloneHandoffCommitted() && this.warmupSocket?.readyState === WebSocket.OPEN) {
      this.warmupSocket.send(JSON.stringify({ type: 'leave_warmup' }))
      if (this.warmupSocket !== this.socket) this.warmupSocket.close()
    }
    this.warmupSuppressed = true
    this.readyNotice?.close()
    this.readyNotice = null
    this.manuallyDisconnected = true
    this.authenticated = false
    this.authenticatedPlayer = null
    this.recoveryStatusPending = false
    this.desiredMode = null
    this.desiredMapIds = []
    this.desiredPreferredRegion = null
    this.lastConnection = null
    this.manualConnectionMatchId = null
    this.activeApiUrl = null
    this.hostApiUrl = null
    this.reconnectAttempt = 0
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    this.stopPing()
    if (leaveQueue && this.socket?.readyState === WebSocket.OPEN) {
      try {
        this.socket.send(JSON.stringify({ type: 'leave_queue' }))
      } catch (error) {
        console.warn('[Matchmaking] could not leave queue during logout', error)
      }
    }
    this.socket?.close()
    this.socket = null
    this.renderer = null
  }

  joinQueue(
    mode: unknown,
    mapIds: unknown,
    allowRegionExpansion: unknown,
    preferredRegion: unknown,
    eligibleRegions: unknown,
    withBots?: unknown
  ): void {
    if (!isMatchmakingMode(mode)) throw new Error('Unsupported matchmaking mode')
    if (withBots !== undefined && typeof withBots !== 'boolean')
      throw new Error('Invalid Play with Bots choice')
    if (!isMapIds(mapIds)) throw new Error('Select at least one valid matchmaking map')
    if (typeof allowRegionExpansion !== 'boolean')
      throw new Error('Invalid regional search preference')
    if (!isPreferredRegion(preferredRegion)) throw new Error('Invalid matchmaking region')
    if (!isEligibleRegions(eligibleRegions)) throw new Error('Invalid eligible matchmaking regions')
    if (mode === 'ffa' || mode === 'arena') {
      for (const matchId of this.leftFfaMatchIds) {
        this.cancelledMatchIds.delete(matchId)
        this.seenMatchEvents.delete(`match_found:${matchId}`)
      }
      this.leftFfaMatchIds.clear()
    }
    for (const matchId of this.leftWarmupMatchIds) {
      this.cancelledMatchIds.delete(matchId)
      this.seenMatchEvents.delete(`match_found:${matchId}`)
    }
    this.leftWarmupMatchIds.clear()
    this.desiredMode = mode
    this.desiredMapIds = [...mapIds]
    this.desiredAllowRegionExpansion = allowRegionExpansion
    this.desiredPreferredRegion = preferredRegion ?? null
    this.desiredEligibleRegions = [...eligibleRegions]
    this.desiredWithBots = withBots === true
    this.send({
      type: 'join_queue',
      mode,
      mapIds,
      allowRegionExpansion,
      eligibleRegions,
      rejoinWarmup: true,
      ...(withBots === true ? { withBots: true } : {}),
      ...(preferredRegion ? { preferredRegion } : {})
    })
  }

  async playWithBots(): Promise<void> {
    if (isCs16RankedMode(this.desiredMode)) {
      return this.joinWarmup(this.desiredMode, this.desiredMapIds)
    }
    this.send({ type: 'play_with_bots' })
  }

  leaveQueue(): void {
    this.desiredMode = null
    this.desiredMapIds = []
    this.desiredPreferredRegion = null
    this.desiredEligibleRegions = []
    this.desiredWithBots = false
    this.send({ type: 'leave_queue' })
  }

  /** Leaves a drop-in game during its warmup. The server frees the seat, and the
   * match_cancelled it sends back closes the game. */
  async leaveDropIn(matchId: unknown): Promise<void> {
    if (typeof matchId !== 'string' || !uuidPattern.test(matchId)) throw new Error('Invalid match')
    this.send({ type: 'leave_drop_in', matchId })
  }

  async leaveFfa(matchId: unknown): Promise<void> {
    if (typeof matchId !== 'string' || !uuidPattern.test(matchId))
      throw new Error('Invalid FFA session')
    if (this.warmupMatchId === matchId) {
      const socket = this.warmupSocket
      if (socket?.readyState !== WebSocket.OPEN) throw new Error('Reconnect before leaving FFA')
      socket.send(JSON.stringify({ type: 'leave_ffa', matchId }))
      await this.leaveWarmup()
      return
    }
    if (!this.ffaMatchIds.has(matchId) || this.lastConnection?.matchId !== matchId)
      throw new Error('No active FFA session to leave')
    this.send({ type: 'leave_ffa', matchId })
    this.leftFfaMatchIds.add(matchId)
    this.cancelledMatchIds.add(matchId)
    this.lastConnection = null
    this.manualConnectionMatchId = null
    clearMatchAssetPreload(matchId)
    if (this.desiredMode === 'ffa' || this.desiredMode === 'arena') {
      this.desiredMode = null
      this.desiredMapIds = []
    }
    this.closeGameForMatch(matchId)
    discordPresence.finishMatch()
    this.notify({
      type: 'match_cancelled',
      matchId,
      reason: 'PLAYER_DECLINED',
      message: 'Left FFA.'
    })
  }

  getQueueStatus(): void {
    this.send({ type: 'get_queue_status' })
  }

  sendPartyMessage(message: unknown): void {
    if (typeof message !== 'string' || message.trim().length === 0 || message.length > 300) {
      throw new Error('Party messages must contain 1-300 characters')
    }
    this.send({ type: 'party_chat_send', message: message.trim() })
  }

  sendGlobalMessage(message: unknown, scope: unknown): void {
    if (typeof message !== 'string' || message.trim().length === 0 || message.length > 300) {
      throw new Error('Chat messages must contain 1-300 characters')
    }
    if (!isGlobalChatScope(scope)) throw new Error('Invalid chat room')
    this.send({ type: 'global_chat_send', scope, message: message.trim() })
  }

  setGlobalChatLanguage(language: unknown): void {
    if (!isGlobalChatLanguage(language)) throw new Error('Invalid global chat language')
    this.globalChatLanguage = language
    if (this.socket?.readyState === WebSocket.OPEN && this.authenticated) {
      this.send({ type: 'global_chat_set_language', language })
    }
  }

  joinVoice(context: unknown): void {
    if (!isVoiceContext(context)) throw new Error('Invalid voice channel')
    this.send({ type: 'voice_join', context })
  }

  leaveVoice(): void {
    // Leaving voice is best-effort. The renderer tears a voice session down when
    // a match ends, when the dock unmounts and while signing out, all of which
    // can happen after the socket is already gone. Rejecting those calls only
    // produced "Error occurred in handler for 'matchmaking:voice-leave'" noise
    // because there is nothing left to leave.
    if (this.socket?.readyState !== WebSocket.OPEN) return
    this.send({ type: 'voice_leave' })
  }

  sendVoiceSignal(targetPlayerId: unknown, signalType: unknown, signal: unknown): void {
    if (
      typeof targetPlayerId !== 'string' ||
      targetPlayerId.length < 1 ||
      targetPlayerId.length > 80
    ) {
      throw new Error('Invalid voice peer')
    }
    if (!isVoiceSignalType(signalType)) throw new Error('Invalid voice signal type')
    if (typeof signal !== 'string' || signal.length < 1 || signal.length > 24_000) {
      throw new Error('Invalid voice signal')
    }
    this.send({ type: 'voice_signal', targetPlayerId, signalType, signal })
  }

  respondReady(matchId: unknown, accepted: unknown): void {
    if (typeof matchId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(matchId)) {
      throw new Error('Invalid match ready check')
    }
    if (typeof accepted !== 'boolean') throw new Error('Invalid ready response')
    this.send({ type: 'match_ready_response', matchId, accepted })
  }

  async reconnectGame(): Promise<void> {
    const matchId = this.lastConnection?.matchId
    try {
      await this.reconnectGameUnchecked()
    } catch (error) {
      if (matchId)
        void this.reportStorageFailure({
          matchId,
          error,
          apiUrl: this.activeApiUrl ?? this.hostApiUrl ?? API_BASE_URL
        })
      throw error
    }
  }

  private async reconnectGameUnchecked(): Promise<void> {
    if (!this.lastConnection) throw new Error('No previous match connection is available')
    const connection = this.lastConnection
    if (this.cs13Matches.has(connection.matchId)) {
      await this.prepareMatchAssets(connection.matchId)
      await launchCs13Match(
        connection,
        (code, signal) => this.handleGameProcessExit(connection.matchId, code, signal),
        () =>
          !this.cancelledMatchIds.has(connection.matchId) &&
          !this.finishedMatchIds.has(connection.matchId),
        this.activeApiUrl ?? this.hostApiUrl ?? API_BASE_URL,
        (active, channel) => this.notifyLocalVoicePtt(connection.matchId, active, channel),
        true
      )
      if (
        this.cancelledMatchIds.has(connection.matchId) ||
        this.finishedMatchIds.has(connection.matchId)
      )
        return
      this.yieldLauncherToGame()
      return
    }
    if (isCounterStrikeActiveForMatch(connection.matchId)) {
      console.info('[GameLaunch] ignored reconnect while Counter-Strike is already active', {
        matchId: connection.matchId
      })
      return
    }
    if (!this.fastDlMatchIds.has(connection.matchId)) {
      await this.waitForMatchAssetsOrFastDl(
        connection.matchId,
        this.prepareMatchAssets(connection.matchId)
      )
    }
    await launchCounterStrikeForMatch({
      ...connection,
      isCurrent: () => this.lastConnection?.matchId === connection.matchId,
      forceRestart: true,
      onVoicePtt: (active, channel) =>
        this.notifyLocalVoicePtt(connection.matchId, active, channel),
      apiUrl: this.hostApiUrl ?? this.activeApiUrl ?? API_BASE_URL,
      onExit: ({ code, signal }) => {
        this.handleGameProcessExit(connection.matchId, code, signal)
      }
    })
    this.yieldLauncherToGame()
    discordPresence.setInGame(true)
  }

  async copyConnection(matchId: unknown): Promise<void> {
    if (typeof matchId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(matchId)) {
      throw new Error('Invalid match connection request')
    }
    if (
      this.lastConnection?.matchId !== matchId ||
      this.cancelledMatchIds.has(matchId) ||
      this.finishedMatchIds.has(matchId)
    ) {
      throw new Error('This match is no longer available')
    }
    if (this.manualConnectionMatchId !== matchId)
      throw new Error('Ranked matches require the desktop launcher.')
    const apiUrl = this.hostApiUrl ?? this.activeApiUrl
    const token = getSessionToken()
    if (!apiUrl || !token) throw new Error('Reconnect to matchmaking before copying the command')
    if (!this.fastDlMatchIds.has(matchId)) {
      await this.waitForMatchAssetsOrFastDl(matchId, this.prepareMatchAssets(matchId))
    }
    const response = await fetch(
      `${apiUrl.replace(/\/$/, '')}/matchmaking/matches/${encodeURIComponent(matchId)}/manual-connection`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15_000)
      }
    )
    if (!response.ok) throw new Error('Could not activate manual connection. Please retry.')
    const value: unknown = await response.json()
    // This token only works after the server has added it to its match-local allowlist.
    clipboard.writeText(manualConnectionCommand(value))
  }

  async reportPlayer(
    matchId: unknown,
    targetPlayerId: unknown,
    reason: unknown,
    description: unknown
  ): Promise<void> {
    if (
      typeof matchId !== 'string' ||
      !uuidPattern.test(matchId) ||
      typeof targetPlayerId !== 'string' ||
      !uuidPattern.test(targetPlayerId) ||
      !['CHEATING', 'GRIEFING', 'TOXIC_COMMUNICATION', 'AFK_THROWING', 'OTHER'].includes(
        String(reason)
      ) ||
      typeof description !== 'string' ||
      description.trim().length < 3 ||
      description.trim().length > 300
    ) {
      throw new Error('Choose a reason and enter 3 to 300 characters before reporting.')
    }
    const token = getSessionToken()
    if (!token) throw new Error('Sign in before reporting a player.')
    const baseUrl = this.activeApiUrl ?? this.hostApiUrl ?? API_BASE_URL
    const response = await fetch(new URL(`/matches/${matchId}/reports`, baseUrl), {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ targetPlayerId, reason, description: description.trim() }),
      signal: AbortSignal.timeout(10_000)
    })
    if (response.ok) return
    const body: unknown = await response.json().catch(() => null)
    const code = body && typeof body === 'object' && 'error' in body ? String(body.error) : ''
    if (code === 'ALREADY_REPORTED') throw new Error('You have already reported this player.')
    if (code === 'MATCH_NOT_LIVE') throw new Error('This match is no longer live.')
    if (code === 'PLAYER_NOT_IN_MATCH') throw new Error('This player is not in your match.')
    throw new Error('Could not submit the report. Please try again.')
  }

  private refreshDiscordPartyPresence(): void {
    void getParty()
      .then((party) => discordPresence.setParty(party))
      .catch((error: unknown) => {
        console.warn(
          '[DiscordPresence] could not refresh party state',
          error instanceof Error ? error.message : String(error)
        )
      })
  }

  private prepareMatchAssets(matchId: string): Promise<void> {
    const hostApiUrl = this.hostApiUrl ?? this.activeApiUrl
    if (!hostApiUrl) throw new Error('The match asset server is unavailable.')
    return startMatchAssetPreload(
      matchId,
      hostApiUrl,
      (progress) => {
        if (!this.fastDlMatchIds.has(matchId)) {
          this.notify({ type: 'match_assets_progress', matchId, ...progress })
        }
      },
      this.cs13Matches.has(matchId) ? 'cs13' : 'cs16'
    )
  }

  private async waitForMatchAssetsOrFastDl(
    matchId: string,
    assetsReady: Promise<void>
  ): Promise<void> {
    let fallbackTimer: ReturnType<typeof setInterval> | null = null
    const deadline = Date.now() + MATCH_ASSET_FASTDL_WAIT_MS
    const fastDlReady = new Promise<'fastdl'>((resolve) => {
      fallbackTimer = setInterval(() => {
        if (
          Date.now() >= deadline &&
          canUseMatchFastDlFallback(matchId) &&
          !isPreloadingMatchMap(matchId)
        )
          resolve('fastdl')
      }, 1_000)
    })
    let reason = 'launcher download exceeded the wait limit'
    try {
      const result = await Promise.race([assetsReady.then(() => 'ready' as const), fastDlReady])
      if (result === 'ready') {
        if (this.fastDlMatchIds.delete(matchId)) {
          this.notify({
            type: 'match_assets_progress',
            matchId,
            status: 'ready',
            completedFiles: 0,
            totalFiles: 0
          })
        }
        return
      }
    } catch (error) {
      if (!canUseMatchFastDlFallback(matchId) || isPreloadingMatchMap(matchId)) throw error
      reason = error instanceof Error ? error.message : String(error)
    } finally {
      if (fallbackTimer) clearInterval(fallbackTimer)
    }
    this.fastDlMatchIds.add(matchId)
    console.warn('[MatchAssets] using in-game resource download', { matchId, reason })
    // The game is still about to start; keep background downloads paused.
    clearMatchAssetPreload(matchId, false)
    this.notify({
      type: 'match_assets_progress',
      matchId,
      status: 'fastdl',
      completedFiles: 0,
      totalFiles: 0
    })
  }

  private handleGameProcessExit(matchId: string, code: number | null, signal: string | null): void {
    releaseCatalogDownloads(matchId)
    if (this.warmupMatchIds.has(matchId)) {
      this.notify({ type: 'game_process_exited', matchId, code, signal, whileQueued: true })
      if (this.warmupMatchId === matchId) {
        this.focusLauncher()
        void this.leaveWarmup('game-process-exited').catch((error) =>
          console.warn('[QueueWarmup] cleanup failed', error)
        )
      }
      return
    }
    markPostGameUpdateCheckPending()
    discordPresence.setInGame(false)
    this.focusLauncher()
    this.notify({ type: 'game_process_exited', matchId, code, signal })
  }

  private focusLauncher(urgent = false, attentionDurationMs = MATCH_ATTENTION_DURATION_MS): void {
    const window = this.renderer ? BrowserWindow.fromWebContents(this.renderer) : null
    if (!window || window.isDestroyed()) return
    if (process.platform === 'linux') {
      // Re-stacking an already focused fullscreen X11 window can stall Electron
      // until the user switches windows, blocking sockets and the ready deadline.
      // Let the window manager handle activation; never force topmost/moveTop.
      if (window.isMinimized()) window.restore()
      if (!window.isVisible()) window.showInactive()
      if (!window.isFocused()) {
        if (urgent) window.flashFrame(true)
        window.focus()
      }
      return
    }
    if (window.isMinimized()) window.restore()
    window.show()
    if (urgent) {
      if (this.matchAttentionWindow !== window) {
        if (this.matchAttentionTimer) clearTimeout(this.matchAttentionTimer)
        if (this.matchAttentionWindow && !this.matchAttentionWindow.isDestroyed()) {
          if (this.restoreMatchWindowTopmost) this.matchAttentionWindow.setAlwaysOnTop(false)
        }
        this.restoreMatchWindowTopmost = !window.isAlwaysOnTop()
        this.matchAttentionWindow = window
      }
      if (this.restoreMatchWindowTopmost) window.setAlwaysOnTop(true, 'screen-saver')
      if (this.matchAttentionTimer) clearTimeout(this.matchAttentionTimer)
      this.matchAttentionTimer = setTimeout(() => {
        this.matchAttentionTimer = null
        if (!window.isDestroyed() && this.restoreMatchWindowTopmost) window.setAlwaysOnTop(false)
        this.matchAttentionWindow = null
        this.restoreMatchWindowTopmost = false
      }, attentionDurationMs)
      window.moveTop()
    }
    app.focus({ steal: urgent })
    window.focus()
  }

  private yieldLauncherToGame(): void {
    const window = this.renderer ? BrowserWindow.fromWebContents(this.renderer) : null
    if (!window || window.isDestroyed()) return

    if (this.matchAttentionTimer) {
      clearTimeout(this.matchAttentionTimer)
      this.matchAttentionTimer = null
    }
    if (
      this.matchAttentionWindow &&
      !this.matchAttentionWindow.isDestroyed() &&
      this.restoreMatchWindowTopmost
    ) {
      this.matchAttentionWindow.setAlwaysOnTop(false)
    } else if (window.isAlwaysOnTop()) {
      window.setAlwaysOnTop(false)
    }
    this.matchAttentionWindow = null
    this.restoreMatchWindowTopmost = false

    if (isStandaloneLauncherRetained()) {
      window.flashFrame(false)
      window.blur()
      return
    }

    // On Linux, minimizing a fullscreen Wayland launcher is insufficient when
    // GoldSrc/Proton activates its X11 window: the compositor can raise the
    // launcher again. Unmap it completely until a ready check or game exit.
    if (process.platform === 'linux') {
      window.flashFrame(false)
      if (window.isVisible()) window.hide()
      return
    }
    if (!window.isMinimized()) window.minimize()
  }

  private openSocket(reconnecting: boolean, apiUrl?: string, handoff = false): void {
    if (this.socketOpening) return
    const token = getSessionToken()
    if (!token) throw new Error('Sign in before connecting to matchmaking')
    this.socketOpening = true
    this.notify({
      type: 'connection_state',
      state: handoff ? 'handoff' : reconnecting ? 'reconnecting' : 'connecting'
    })
    void this.createSocket(token, apiUrl, handoff)
      .catch((error: unknown) => {
        console.warn('[Matchmaking] WebSocket setup failed', error)
        if (handoff) {
          this.socket?.close()
        } else {
          this.notify({ type: 'connection_state', state: 'reconnecting' })
          this.scheduleReconnect()
        }
      })
      .finally(() => {
        this.socketOpening = false
      })
  }

  private async createSocket(token: string, apiUrl?: string, handoff = false): Promise<void> {
    await activateIcafeBranch(token)
    let targetApiUrl = apiUrl ?? this.hostApiUrl
    let probingPreviousHost = false
    let socket: WebSocket
    let websocketUrl: string
    try {
      const owner = getSessionUsername()
      if (!targetApiUrl && owner && this.checkedRecoveryOwner !== owner) {
        this.checkedRecoveryOwner = owner
        matchmakingDiagnostics.setOwner(owner)
        const previous = await matchmakingDiagnostics.lastMatchOrigin()
        if (previous) {
          // Disk state is only a hint. Only a currently registered origin may receive the session.
          const nodes = await getMatchmakingNodes(false).catch(() => [])
          targetApiUrl = nodes.find((node) => new URL(node.publicApiUrl).origin === previous)?.publicApiUrl ?? null
          probingPreviousHost = Boolean(targetApiUrl)
        }
      }
      targetApiUrl ??= await resolvePreferredMatchmakingApiUrl()
      if (this.manuallyDisconnected || token !== getSessionToken()) return
      websocketUrl = toMatchmakingWsUrl(targetApiUrl)
      if (LOCAL_DEVELOPMENT && !isLoopbackBackend(websocketUrl))
        throw new Error('Local development cannot connect to a remote matchmaking node')
      socket = new WebSocket(websocketUrl)
    } catch (error) {
      console.warn('[Matchmaking] could not create WebSocket connection', error)
      if (handoff) {
        this.socket?.close()
      } else {
        this.notify({ type: 'connection_state', state: 'reconnecting' })
        this.scheduleReconnect()
      }
      return
    }
    if (!handoff) this.socket = socket
    let socketAuthenticated = false
    const branchRefresh = setInterval(() => {
      if (socketAuthenticated && socket.readyState === WebSocket.OPEN) {
        if (socket === this.warmupSocket && socket !== this.socket)
          socket.send(JSON.stringify({ type: 'ping' }))
        void activateIcafeBranch(token)
      }
    }, 2 * 60_000)
    branchRefresh.unref?.()
    const connectionTimeout = setTimeout(() => {
      if (socketAuthenticated || socket.readyState === WebSocket.CLOSED) return
      console.warn('[Matchmaking] connection handshake timed out; reconnecting')
      socket.close()
    }, CONNECTION_TIMEOUT_MS)
    connectionTimeout.unref?.()

    socket.addEventListener('message', (event) => {
      if (
        (!handoff && this.socket !== socket && this.warmupSocket !== socket) ||
        typeof event.data !== 'string'
      )
        return
      let parsed: unknown
      try {
        parsed = JSON.parse(event.data)
      } catch {
        this.notify({ type: 'error', code: 'INVALID_MESSAGE', message: 'Invalid server message' })
        return
      }
      if (!isServerMessage(parsed, websocketUrl)) {
        this.traceDiagnostic(
          'rejected_schema',
          parsed && typeof parsed === 'object' ? parsed : { type: 'invalid_message' }
        )
        this.notify({ type: 'error', code: 'INVALID_MESSAGE', message: 'Invalid server message' })
        return
      }
      this.traceDiagnostic('socket_received', parsed)
      if (probingPreviousHost && !parsed.whileQueued) {
        if (parsed.type === 'error' && parsed.code === 'NOT_QUEUED' && socket === this.socket) {
          probingPreviousHost = false
          this.reconnectAfterMatch()
          return
        }
        if ('matchId' in parsed || parsed.type === 'queue_status') probingPreviousHost = false
      }
      if (parsed.whileQueued || ('matchId' in parsed && this.warmupMatchIds.has(parsed.matchId))) {
        if (
          'matchId' in parsed &&
          this.cancelledMatchIds.has(parsed.matchId) &&
          parsed.type !== 'match_finished'
        )
          return
        this.handleWarmup(parsed, socket)
        return
      }
      if (this.socket !== socket && this.warmupSocket === socket && socketAuthenticated) {
        if (parsed.type === 'party_presence_ping')
          socket.send(JSON.stringify({ type: 'party_presence_pong', nonce: parsed.nonce }))
        if (parsed.type === 'server_restarting') noteHelperServerUpdate()
        return
      }
      if (parsed.type === 'error' && parsed.code === 'UNAUTHORIZED' && !socketAuthenticated) {
        this.notify(parsed)
        this.disconnect()
        clearSessionToken()
        return
      }
      if (parsed.type === 'pong') {
        if (parsed.serverNow && syncServerClock(parsed.serverNow)) {
          this.notify({ type: 'clock_sync', serverNow: parsed.serverNow })
        }
        this.clearPongTimeout()
        return
      }
      if (parsed.type === 'server_restarting') {
        if (!socketAuthenticated) return
        noteHelperServerUpdate()
        this.recoveryStatusPending = false
        this.restartReconnectAtMs = Date.now() + parsed.retryAfterMs
        this.notify(parsed)
        this.handleSocketDisconnect(socket)
        socket.close()
        return
      }
      // A cached result still answers recovery even when its UI effects ran already.
      if (parsed.type === 'match_finished' || parsed.type === 'match_cancelled')
        this.recoveryStatusPending = false
      if (
        'matchId' in parsed &&
        typeof parsed.matchId === 'string' &&
        (this.cancelledMatchIds.has(parsed.matchId) || this.finishedMatchIds.has(parsed.matchId))
      ) {
        return
      }
      if (parsed.type === 'match_found' || parsed.type === 'match_roster') {
        if (parsed.mode === 'ffa' || parsed.mode === 'arena') {
          this.ffaMatchIds.add(parsed.matchId)
          if (this.ffaMatchIds.size > 128)
            this.ffaMatchIds.delete(this.ffaMatchIds.values().next().value!)
        }
        if (parsed.mode === 'cs13_3v3' || parsed.mode === 'cs13_1v1') {
          this.cs13Matches.add(parsed.matchId)
          // Keep this defensive history bounded across long-running launcher sessions.
          if (this.cs13Matches.size > 128) {
            const oldest = this.cs13Matches.values().next().value
            if (oldest) this.cs13Matches.delete(oldest)
          }
        }
        this.hostApiUrl = parsed.hostApiUrl
        // The backend decides whether Ranked currently permits manual Web Play connections.
        this.manualConnectionMatchId = parsed.matchId
      }
      if (
        parsed.type === 'match_ready_check' &&
        (readyCheckRemainingMs(parsed.deadline, parsed.serverNow, serverClockNow()) ?? 0) <= 0
      )
        return
      if (
        // Readiness is server-authoritative. Keep the warmup game alive while
        // anyone is pending; a decline/timeout must leave it playable.
        (parsed.type === 'match_server_starting' || parsed.type === 'match_countdown') &&
        this.warmupMatchId
      ) {
        void this.leaveWarmup().catch((error) =>
          console.warn('[QueueWarmup] could not close after all players accepted', error)
        )
      }
      if (
        parsed.type === 'match_found' &&
        this.seenMatchEvents.has(`${parsed.type}:${parsed.matchId}`)
      ) {
        return
      }
      if (
        parsed.type === 'match_cancelled' ||
        parsed.type === 'match_finished' ||
        parsed.type === 'match_countdown' ||
        parsed.type === 'queue_left' ||
        ((parsed.type === 'match_ready_check' || parsed.type === 'match_ready_updated') &&
          this.authenticatedPlayer &&
          parsed.acceptedPlayerIds.includes(this.authenticatedPlayer.id))
      ) {
        this.readyNotice?.close()
        this.readyNotice = null
      }
      if (parsed.type === 'connected') {
        socket.send(
          JSON.stringify({
            type: 'authenticate',
            token,
            globalChatLanguage: this.globalChatLanguage,
            client: process.platform === 'darwin' || (process.platform === 'win32' && process.env.SIXTEEN_WINDOWS_XASH === '1') ? 'web' : 'desktop'
          })
        )
        return
      }
      if (parsed.type === 'party_presence_ping') {
        socket.send(JSON.stringify({ type: 'party_presence_pong', nonce: parsed.nonce }))
        return
      }
      if (parsed.type === 'authenticated') {
        if (parsed.serverNow) syncServerClock(parsed.serverNow)
        socketAuthenticated = true
        this.authenticatedPlayer = parsed.player
        discordPresence.setAuthenticated(true)
        this.refreshDiscordPartyPresence()
        clearTimeout(connectionTimeout)
        if (handoff) {
          const oldSocket = this.socket
          this.socket = socket
          this.hostApiUrl = targetApiUrl ?? null
          this.activeApiUrl = targetApiUrl ?? null
          this.authenticated = true
          this.recoveryStatusPending = true
          socket.send(JSON.stringify({ type: 'get_queue_status' }))
          if (oldSocket !== this.warmupSocket) oldSocket?.close()
        } else {
          this.authenticated = true
          this.activeApiUrl = targetApiUrl ?? null
          this.reconnectAttempt = 0
          this.recoveryStatusPending = true
          socket.send(JSON.stringify({ type: 'get_queue_status' }))
          if (this.desiredMode && this.desiredMapIds.length > 0) {
            socket.send(
              JSON.stringify({
                type: 'join_queue',
                mode: this.desiredMode,
                mapIds: this.desiredMapIds,
                allowRegionExpansion: this.desiredAllowRegionExpansion,
                eligibleRegions: this.desiredEligibleRegions,
                ...(this.desiredWithBots ? { withBots: true } : {}),
                ...(this.desiredPreferredRegion
                  ? { preferredRegion: this.desiredPreferredRegion }
                  : {})
              })
            )
          }
        }
        this.startPing()
        this.notify({ type: 'connection_endpoint', apiUrl: this.activeApiUrl, websocketUrl })
        void startSkinAssetSync(this.activeApiUrl ?? API_BASE_URL, (progress) =>
          this.notify({ type: 'skin_assets_sync_progress', ...progress })
        ).catch((error: unknown) => {
          console.warn('[Matchmaking] background skin asset sync failed', error)
        })
      } else if (parsed.type === 'queue_status' || parsed.type === 'match_ready_check') {
        this.recoveryStatusPending = false
        if (parsed.type === 'queue_status') {
          this.freshProcess = false
          discordPresence.setQueue(parsed.mode, parsed.mapIds)
          this.desiredMode = parsed.mode
          this.desiredMapIds = [...parsed.mapIds]
          this.desiredAllowRegionExpansion = parsed.allowRegionExpansion
          this.desiredPreferredRegion = parsed.region
        }
        if (parsed.type === 'match_ready_check') {
          this.freshProcess = false
          // Deliver the deadline before optional native desktop attention.
          this.notify(parsed)
          if (
            !this.authenticatedPlayer ||
            !parsed.acceptedPlayerIds.includes(this.authenticatedPlayer.id)
          )
            this.showReadyNotification(parsed.matchId, parsed.deadline)
          this.focusLauncher(true)
          return
        }
      } else if (parsed.type === 'queue_joined') {
        this.freshProcess = false
        discordPresence.setQueue(parsed.mode, parsed.mapIds)
        this.desiredMode = parsed.mode
        this.desiredMapIds = [...parsed.mapIds]
        this.desiredAllowRegionExpansion = parsed.allowRegionExpansion
        this.desiredPreferredRegion = parsed.region
      } else if (parsed.type === 'queue_left') {
        void this.leaveWarmup().catch((error) =>
          console.warn('[QueueWarmup] cleanup failed', error)
        )
        discordPresence.clearQueue()
        this.desiredMode = null
        this.desiredMapIds = []
        this.desiredPreferredRegion = null
      } else if (
        parsed.type === 'error' &&
        (parsed.code === 'MAP_NOT_FOUND' ||
          parsed.code === 'MAP_MODE_UNSUPPORTED' ||
          parsed.code === 'SERVER_RESTARTING')
      ) {
        this.desiredMode = null
        this.desiredMapIds = []
        this.desiredPreferredRegion = null
      } else if (parsed.type === 'match_found') {
        this.freshProcess = false
        discordPresence.setMatch(parsed.mode, parsed.mapId)
        this.desiredMode = null
        this.desiredMapIds = []
        this.desiredPreferredRegion = null
        this.focusLauncher(true)
        const needsHostHandoff = parsed.hostApiUrl !== this.activeApiUrl
        this.hostApiUrl = parsed.hostApiUrl
        if (needsHostHandoff) {
          this.authenticated = false
          this.openSocket(false, parsed.hostApiUrl, true)
        }
        void startMatchAssetPreload(
          parsed.matchId,
          parsed.hostApiUrl,
          (progress) =>
            this.fastDlMatchIds.has(parsed.matchId)
              ? undefined
              : this.notify({
                  type: 'match_assets_progress',
                  matchId: parsed.matchId,
                  ...progress
                }),
          parsed.mode === 'cs13_3v3' || parsed.mode === 'cs13_1v1' ? 'cs13' : 'cs16'
        ).catch((error: unknown) =>
          this.cancelledMatchIds.has(parsed.matchId) ||
          this.fastDlMatchIds.has(parsed.matchId) ||
          canUseMatchFastDlFallback(parsed.matchId)
            ? undefined
            : this.notify({
                type: 'error',
                code: 'MATCH_ASSET_PRELOAD_FAILED',
                message:
                  error instanceof Error
                    ? error.message
                    : 'Could not prepare the required match assets.'
              })
        )
      } else if (parsed.type === 'match_connect') {
        // Restoring a live match is not permission to restart its game. The
        // standalone helper reopens Electron after exit (including crashes).
        // Keep reconnect available without creating a crash/relaunch loop.
        if (this.freshProcess || this.lastConnection?.matchId === parsed.matchId) {
          this.traceDiagnostic('auto_launch_skipped', {
            type: 'game_process_decision',
            matchId: parsed.matchId,
            reason: this.freshProcess ? 'RESTORED_MATCH_REQUIRES_RECONNECT' : 'REPEATED_CONNECT'
          })
          this.recoveryStatusPending = false
          this.lastConnection = parsed
          this.notify(parsed)
          if (
            this.freshProcess &&
            !isCounterStrikeActiveForMatch(parsed.matchId) &&
            !isCs13ActiveForMatch(parsed.matchId)
          ) {
            this.notify({
              type: 'game_process_exited',
              matchId: parsed.matchId,
              code: null,
              signal: null
            })
          }
          // The launcher restarted as administrator because the game needed it:
          // the player already asked for this launch, so it continues by itself,
          // once. A moment later, so the restored roster has said which game it is.
          if (this.adminRetryPending && this.freshProcess) {
            this.adminRetryPending = false
            const matchId = parsed.matchId
            this.traceDiagnostic('admin_retry_launch', { type: 'game_process_decision', matchId })
            setTimeout(() => {
              if (
                this.lastConnection?.matchId !== matchId ||
                this.cancelledMatchIds.has(matchId) ||
                this.finishedMatchIds.has(matchId) ||
                isCounterStrikeActiveForMatch(matchId) ||
                isCs13ActiveForMatch(matchId)
              )
                return
              void this.reconnectGame().catch((error: unknown) =>
                this.notify({
                  type: 'error',
                  code: 'MATCH_PREPARATION_FAILED',
                  message: error instanceof Error ? error.message : 'GAME_LAUNCH_FAILED'
                })
              )
            }, ADMIN_RETRY_LAUNCH_DELAY_MS)
          }
          return
        }
        if (this.cs13Matches.has(parsed.matchId)) {
          this.recoveryStatusPending = false
          this.lastConnection = parsed
          void this.prepareMatchAssets(parsed.matchId)
            .then(async () => {
              await this.leaveWarmup()
              return launchCs13Match(
                parsed,
                (code, signal) => this.handleGameProcessExit(parsed.matchId, code, signal),
                () =>
                  !this.cancelledMatchIds.has(parsed.matchId) &&
                  !this.finishedMatchIds.has(parsed.matchId),
                this.activeApiUrl ?? this.hostApiUrl ?? API_BASE_URL,
                (active, channel) => this.notifyLocalVoicePtt(parsed.matchId, active, channel)
              )
            })
            .then(() => {
              if (
                this.cancelledMatchIds.has(parsed.matchId) ||
                this.finishedMatchIds.has(parsed.matchId)
              )
                return
              this.yieldLauncherToGame()
              discordPresence.setInGame(true)
            })
            .catch((error: unknown) => {
              void this.reportStorageFailure({
                matchId: parsed.matchId,
                error,
                apiUrl: this.activeApiUrl ?? this.hostApiUrl ?? API_BASE_URL
              })
              this.notify({
                type: 'error',
                code: 'MATCH_PREPARATION_FAILED',
                message: error instanceof Error ? error.message : 'CS13_LAUNCH_FAILED'
              })
            })
          this.notify(parsed)
          return
        }
        this.recoveryStatusPending = false
        this.lastConnection = parsed
        this.traceDiagnostic('auto_launch_waiting', {
          type: 'game_process_decision',
          matchId: parsed.matchId,
          reason: 'WAITING_FOR_ASSETS'
        })
        // Joining an existing FFA can deliver a roster and connect without match_found.
        // Preparation reuses any in-flight or completed preload for this match.
        const assetsReady = this.prepareMatchAssets(parsed.matchId)
        void this.waitForMatchAssetsOrFastDl(parsed.matchId, assetsReady)
          .then(async () => {
            if (
              this.cancelledMatchIds.has(parsed.matchId) ||
              this.finishedMatchIds.has(parsed.matchId)
            ) {
              return
            }
            await this.leaveWarmup()
            if (
              this.cancelledMatchIds.has(parsed.matchId) ||
              this.finishedMatchIds.has(parsed.matchId)
            )
              return
            await launchCounterStrikeForMatch({
              ...parsed,
              isCurrent: () => this.lastConnection?.matchId === parsed.matchId,
              apiUrl: this.hostApiUrl ?? this.activeApiUrl ?? API_BASE_URL,
              onVoicePtt: (active, channel) =>
                this.notifyLocalVoicePtt(parsed.matchId, active, channel),
              onExit: ({ code, signal }) => {
                this.handleGameProcessExit(parsed.matchId, code, signal)
              }
            })
            this.yieldLauncherToGame()
            discordPresence.setInGame(true)
          })
          .catch((error: unknown) => {
            if (
              this.cancelledMatchIds.has(parsed.matchId) ||
              this.finishedMatchIds.has(parsed.matchId)
            ) {
              return
            }
            this.notify({
              type: 'error',
              code: 'MATCH_PREPARATION_FAILED',
              message:
                error instanceof Error
                  ? error.message
                  : 'Could not prepare match assets or launch Counter-Strike.'
            })
            void this.reportStorageFailure({
              matchId: parsed.matchId,
              error,
              apiUrl: this.activeApiUrl ?? this.hostApiUrl ?? API_BASE_URL
            })
          })
      } else if (parsed.type === 'match_cancelled') {
        void this.reportConnectionFailure(parsed)
        discordPresence.finishMatch()
        const firstCancellation = !this.cancelledMatchIds.has(parsed.matchId)
        this.cancelledMatchIds.add(parsed.matchId)
        // A public FFA or arena session keeps its ID for as long as the server
        // runs. Mark it rejoinable, or the next join drops its Match Found.
        if (this.ffaMatchIds.has(parsed.matchId)) this.leftFfaMatchIds.add(parsed.matchId)
        if (
          parsed.reason === 'PLAYER_DECLINED' ||
          parsed.reason === 'PLAYER_NOT_READY' ||
          parsed.reason === 'PLAYER_DID_NOT_CONNECT'
        )
          this.leftWarmupMatchIds.add(parsed.matchId)
        this.fastDlMatchIds.delete(parsed.matchId)
        this.lastConnection = null
        this.manualConnectionMatchId = null
        clearMatchAssetPreload(parsed.matchId)
        this.hostApiUrl = null
        if (parsed.message === ANTI_CHEAT_CANCELLED_MESSAGE) {
          if (firstCancellation) {
            const existingTimer = this.matchEndTimers.get(parsed.matchId)
            if (existingTimer) clearTimeout(existingTimer)
            const timer = setTimeout(() => {
              this.matchEndTimers.delete(parsed.matchId)
              this.closeGameForMatch(parsed.matchId)
              this.focusLauncher()
            }, ANTI_CHEAT_NOTICE_GRACE_MS)
            this.matchEndTimers.set(parsed.matchId, timer)
            this.focusLauncher()
          }
        } else {
          this.closeGameForMatch(parsed.matchId)
          this.focusLauncher()
        }
      } else if (parsed.type === 'match_finished' && !this.matchEndTimers.has(parsed.matchId)) {
        discordPresence.finishMatch()
        this.finishedMatchIds.add(parsed.matchId)
        this.fastDlMatchIds.delete(parsed.matchId)
        this.lastConnection = null
        this.manualConnectionMatchId = null
        clearMatchAssetPreload(parsed.matchId)
        this.hostApiUrl = null
        // Keep the game's final round/result screen visible during its grace
        // period. Players already in the launcher can read the result there.
        if (!isCounterStrikeActiveForMatch(parsed.matchId) && !this.cs13Matches.has(parsed.matchId))
          this.focusLauncher(true, MATCH_END_ATTENTION_DURATION_MS)
        const timer = setTimeout(
          () => {
            this.matchEndTimers.delete(parsed.matchId)
            const superseded =
              (this.lastConnection && this.lastConnection.matchId !== parsed.matchId) ||
              (this.warmupMatchId && this.warmupMatchId !== parsed.matchId)
            this.closeGameForMatch(parsed.matchId)
            if (!superseded) this.focusLauncher()
          },
          parsed.mode === 'ffa' ? FFA_ANTHEM_GRACE_MS : parsed.publicFfa ? 0 : MATCH_RESULT_GRACE_PERIOD_MS
        )
        this.matchEndTimers.set(parsed.matchId, timer)
        setTimeout(() => this.reconnectAfterMatch(), 0)
      } else if (parsed.type === 'error' && this.recoveryStatusPending) {
        this.recoveryStatusPending = false
      }
      if (parsed.type === 'match_found') {
        this.seenMatchEvents.add(`${parsed.type}:${parsed.matchId}`)
      }
      if (parsed.type === 'party_updated') {
        this.refreshDiscordPartyPresence()
      } else if (parsed.type === 'party_disbanded') {
        discordPresence.setParty(null)
      }
      this.notify(parsed)
    })
    socket.addEventListener('error', () => {
      console.warn('[Matchmaking] WebSocket connection error')
      if (probingPreviousHost && this.socket === socket) this.activeApiUrl = null
      if (!handoff) this.handleSocketDisconnect(socket)
    })
    socket.addEventListener('close', (event) => {
      if (probingPreviousHost && this.socket === socket) this.activeApiUrl = null
      this.traceDiagnostic('socket_closed', {
        type: 'socket_closed',
        closeCode: event.code,
        wasClean: event.wasClean
      })
      clearTimeout(connectionTimeout)
      clearInterval(branchRefresh)
      if (handoff && this.socket !== socket && !socketAuthenticated) {
        if (!this.manuallyDisconnected) {
          this.notify({
            type: 'error',
            code: 'HOST_HANDOFF_FAILED',
            message: 'Could not connect to the match region. Retrying…'
          })
          this.socket?.close()
        }
        return
      }
      this.handleSocketDisconnect(socket)
    })
  }

  private reconnectAfterMatch(): void {
    if (this.manuallyDisconnected || !this.renderer || this.renderer.isDestroyed()) return

    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null

    const previous = this.socket
    this.socket = null
    this.authenticated = false
    this.recoveryStatusPending = false
    this.activeApiUrl = null
    this.hostApiUrl = null
    this.reconnectAttempt = 0
    this.stopPing()
    previous?.close()

    this.openSocket(true)
  }

  private startPing(): void {
    this.stopPing()
    const ping = (): void => {
      const socket = this.socket
      if (
        !socket ||
        socket.readyState !== WebSocket.OPEN ||
        !this.authenticated ||
        this.pongTimer
      ) {
        return
      }
      try {
        socket.send(JSON.stringify({ type: 'ping' }))
      } catch {
        console.warn('[Matchmaking] heartbeat send failed; reconnecting')
        this.handleSocketDisconnect(socket)
        socket.close()
        return
      }
      // In-game /queue can start a ranked search while the region picker is closed.
      if (isCs16RankedMode(this.desiredMode) && this.desiredAllowRegionExpansion &&
          Date.now() >= this.nextQueueLatencyProbeAt) {
        this.nextQueueLatencyProbeAt = Date.now() + 60_000
        void getMatchmakingNodes(true).catch((error: unknown) =>
          console.warn('[Matchmaking] could not refresh queued regional pings', error)
        )
      }
      this.pongTimer = setTimeout(() => {
        if (this.socket !== socket || !this.authenticated) return
        console.warn('[Matchmaking] heartbeat timed out; reconnecting')
        this.pongTimer = null
        this.handleSocketDisconnect(socket)
        socket.close()
      }, PONG_TIMEOUT_MS)
    }
    ping()
    this.pingTimer = setInterval(ping, PING_INTERVAL_MS)
  }

  private clearPongTimeout(): void {
    if (this.pongTimer) clearTimeout(this.pongTimer)
    this.pongTimer = null
  }

  private stopPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer)
    this.pingTimer = null
    this.clearPongTimeout()
  }

  private handleSocketDisconnect(socket: WebSocket): void {
    if (this.socket !== socket) return
    this.socket = null
    this.authenticated = false
    this.recoveryStatusPending = false
    this.stopPing()
    if (this.manuallyDisconnected) return
    this.notify({ type: 'connection_state', state: 'reconnecting' })
    this.scheduleReconnect()
  }

  private scheduleReconnect(): void {
    if (
      this.manuallyDisconnected ||
      this.reconnectTimer ||
      !this.renderer ||
      this.renderer.isDestroyed()
    )
      return
    const retryDelay = Math.min(
      RECONNECT_BASE_DELAY_MS * 2 ** this.reconnectAttempt++,
      RECONNECT_MAX_DELAY_MS
    )
    const delay = Math.max(retryDelay, this.restartReconnectAtMs - Date.now(), 0)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.openSocket(true, this.hostApiUrl ?? this.activeApiUrl ?? undefined)
    }, delay)
  }

  private send(message: object): void {
    this.traceDiagnostic('send_attempt', message)
    if (this.socket?.readyState !== WebSocket.OPEN || !this.authenticated) {
      this.traceDiagnostic('send_rejected_disconnected', message)
      throw new Error('Matchmaking is not connected yet')
    }
    this.socket.send(JSON.stringify(message))
  }

  private notify(event: MatchmakingEvent): void {
    this.traceDiagnostic('renderer_forward', event)
    if ('matchId' in event && this.warmupMatchIds.has(event.matchId))
      event = { ...event, whileQueued: true }
    if (this.renderer && !this.renderer.isDestroyed()) {
      this.renderer.send(MATCHMAKING_CHANNELS.event, event)
    }
  }

  private notifyLocalVoicePtt(matchId: string, active: boolean, channel: 'team' | 'party'): void {
    this.notify({
      type: 'voice_signal',
      context: { kind: 'match', id: matchId },
      fromPlayerId: '__16competitive_ptt__',
      signalType: 'ice',
      signal: JSON.stringify({ type: 'ptt', active, channel })
    })
  }
}

export const matchmakingConnection = new MatchmakingConnection()
