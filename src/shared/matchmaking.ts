import type { ChatAnnouncement } from './friends'
import type { QueueLeftReason } from './queue-left-reason'
import type { GameLaunchProgress } from './game-launch-progress'
import type {
  NativeHelperSettings,
  NativeHelperSettingsRequest,
  NativeHelperReadiness
} from './native-helper-settings'
import type { NativeHelperPresence, NativeHelperPresenceStatus } from './native-helper-presence'
import type { MatchmakingActivity } from './matchmaking-activity'
import type { ServerCustomGameMode } from './custom-games'
import type { MatchRewardSummary } from './daily-quests'
import type { FriendChatMessage } from './friends'
import type { ProfileXpAward } from './profile-level'

export const MATCHMAKING_CHANNELS = {
  connect: 'matchmaking:connect',
  getNodes: 'matchmaking:get-nodes',
  getOnlinePlayers: 'matchmaking:get-online-players',
  getActivity: 'matchmaking:get-activity',
  selectNode: 'matchmaking:select-node',
  getPreferences: 'matchmaking:get-preferences',
  setAllowRegionExpansion: 'matchmaking:set-allow-region-expansion',
  joinQueue: 'matchmaking:join-queue',
  leaveQueue: 'matchmaking:leave-queue',
  joinWarmup: 'matchmaking:join-warmup',
  leaveWarmup: 'matchmaking:leave-warmup',
  leaveFfa: 'matchmaking:leave-ffa',
  leaveDropIn: 'matchmaking:leave-drop-in',
  playWithBots: 'matchmaking:play-with-bots',
  getQueueStatus: 'matchmaking:get-queue-status',
  getMaps: 'matchmaking:get-maps',
  respondReady: 'matchmaking:respond-ready',
  reconnectGame: 'matchmaking:reconnect-game',
  copyConnection: 'matchmaking:copy-connection',
  reportPlayer: 'matchmaking:report-player',
  voiceJoin: 'matchmaking:voice-join',
  voiceLeave: 'matchmaking:voice-leave',
  voiceSignal: 'matchmaking:voice-signal',
  event: 'matchmaking:event'
} as const

export const MATCHMAKING_MODES = [
  /** Custom games only; the backend never offers it as a queue. */
  '2v2',
  '3v3',
  '5v5',
  'unrated',
  'legacy',
  'legacy_3v3',
  'cs13_3v3',
  'cs13_1v1',
  'casual',
  'ffa',
  'arena'
] as const
export type MatchmakingMode = (typeof MATCHMAKING_MODES)[number]

export const isMatchmakingMode = (value: unknown): value is MatchmakingMode =>
  typeof value === 'string' && (MATCHMAKING_MODES as readonly string[]).includes(value)

export const MATCHMAKING_MODE_LABELS: Record<MatchmakingMode, string> = {
  '2v2': '2v2',
  '3v3': '3v3',
  '5v5': 'Competitive',
  unrated: 'Unrated',
  legacy: 'Legacy',
  legacy_3v3: 'Legacy 3v3',
  cs13_3v3: 'CS13',
  cs13_1v1: '1.3 1v1',
  casual: 'Casual',
  ffa: 'FFA',
  arena: 'Arena'
}

export const RANKED_MATCHMAKING_MODES = ['5v5', '3v3', 'cs13_3v3', 'cs13_1v1'] as const

export const isRankedMatchmakingMode = (mode: string): boolean =>
  (RANKED_MATCHMAKING_MODES as readonly string[]).includes(mode)

/**
 * CS 1.6 ranked (MMR-eligible) queue modes, in preference order. Mirrors the
 * backend's `isCs16RankedMode()` (src/matchmaking/ranked-mode.ts): the ranked
 * list minus the CS 1.3 modes, which keep their own adapter-specific flow.
 * These share the ranked lifecycle: Competitive tab, MR8 bot session while
 * queued, in-game ready check, offline-queue prompt and full results view.
 */
export type Cs16RankedMode = Exclude<(typeof RANKED_MATCHMAKING_MODES)[number], `cs13_${string}`>
export const CS16_RANKED_MODES = RANKED_MATCHMAKING_MODES.filter(
  (mode): mode is Cs16RankedMode => !mode.startsWith('cs13_')
)

export const isCs16RankedMode = (mode: unknown): mode is Cs16RankedMode =>
  typeof mode === 'string' && (CS16_RANKED_MODES as readonly string[]).includes(mode)

/** The CS 1.6 ranked mode to offer first: 5v5 when available, otherwise 3v3. */
export const preferredCs16RankedMode = (available: readonly string[]): Cs16RankedMode | undefined =>
  CS16_RANKED_MODES.find((mode) => available.includes(mode))

/**
 * Whether a play-while-queued warmup in `warmupMode` is the private MR8 ranked
 * bot session. Matches the backend rule: warming up in the queued CS 1.6
 * ranked mode is a bot session, any other mode (for example 3v3 while queued
 * for 5v5) is an ordinary shared warmup. When the queued mode is unknown, a CS
 * 1.6 ranked warmup is assumed to be the bot session, as 5v5 always was.
 */
export const isRankedBotSessionMode = (warmupMode: unknown, queuedMode?: unknown): boolean =>
  isCs16RankedMode(warmupMode) && (queuedMode == null || queuedMode === warmupMode)

/**
 * Custom-room format names; display settings only, never queue or map pool mode IDs.
 * `<mode>_room` names the plain room apart from the queue, `<mode>_race30` the Race to 30 room.
 */
export const FORMAT_NAME_KEYS = [
  'unrated_room',
  'cs13_3v3_room',
  'unrated_race30',
  'cs13_3v3_race30'
] as const
export type FormatNameKey = (typeof FORMAT_NAME_KEYS)[number]
export const isFormatNameKey = (mode: string): mode is FormatNameKey =>
  (FORMAT_NAME_KEYS as readonly string[]).includes(mode)

export type MatchmakingModeNames = Partial<Record<MatchmakingMode | FormatNameKey, string>>

let communityModeNames: MatchmakingModeNames = {}

/** Names the player's community shows for its modes, such as "MR15". */
export const setCommunityModeNames = (names: MatchmakingModeNames): void => {
  communityModeNames = { ...names }
}

export const communityModeName = (mode: string): string | undefined =>
  isMatchmakingMode(mode) || isFormatNameKey(mode) ? communityModeNames[mode] : undefined

export const getMatchmakingModeLabel = (mode: string): string =>
  isMatchmakingMode(mode) ? (communityModeNames[mode] ?? MATCHMAKING_MODE_LABELS[mode]) : mode

export const allowsManualMatchConnection = (mode: unknown, customRoom = false): boolean =>
  (customRoom && (mode === 'cs13_3v3' || mode === 'cs13_1v1')) ||
  mode === '2v2' ||
  mode === '3v3' ||
  mode === 'unrated' ||
  mode === 'legacy' ||
  mode === 'legacy_3v3' ||
  mode === 'casual' ||
  mode === 'ffa' ||
  mode === 'arena'

export interface ManualConnectionDetails {
  host: string
  port: number
  password: string
  manualToken: string
}

export function parseManualConnectionDetails(value: unknown): ManualConnectionDetails {
  if (!value || typeof value !== 'object') throw new Error('Invalid manual connection response')
  const { host, port, password, manualToken } = value as Record<string, unknown>
  if (
    typeof host !== 'string' ||
    !/^(?:[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?|\[[0-9A-Fa-f:]+\])$/.test(host) ||
    !Number.isInteger(port) ||
    (port as number) < 1 ||
    (port as number) > 65535 ||
    typeof password !== 'string' ||
    !/^[A-Za-z0-9_-]{0,128}$/.test(password) ||
    typeof manualToken !== 'string' ||
    !/^m_(?:[A-Za-z0-9_-]{22}|[0-9a-f]{48})$/.test(manualToken)
  ) {
    throw new Error('Invalid manual connection response')
  }
  return { host, port: port as number, password, manualToken }
}

export function manualConnectionCommand(value: unknown): string {
  if (value && typeof value === 'object' && 'game' in value && value.game === 'cs13') {
    const { host, port, password, authAlias, authProof } = value as Record<string, unknown>
    if (
      typeof host !== 'string' ||
      !/^(?:[A-Za-z0-9][A-Za-z0-9.-]*|\[[0-9a-fA-F:]+\])$/.test(host) ||
      host.length > 253 ||
      typeof port !== 'number' ||
      !Number.isInteger(port) ||
      port < 1 ||
      port > 65535 ||
      typeof password !== 'string' ||
      !/^[a-f0-9]{24}$/.test(password) ||
      typeof authAlias !== 'string' ||
      !/^16c13_[a-f0-9]{16}$/.test(authAlias) ||
      typeof authProof !== 'string' ||
      !/^[a-f0-9]{32}$/.test(authProof)
    )
      throw new Error('Invalid manual connection response')
    return `alias ${authAlias} "cmd 16c13_auth ${authProof}"; password "${password}"; connect ${host}:${port}`
  }
  const { host, port, password, manualToken } = parseManualConnectionDetails(value)
  return `setinfo "_16c" "${manualToken}"; password "${password}"; connect ${host}:${port}`
}

export interface QueuedPlayer {
  id: string
  username: string
  mmr: number
}

export interface VoicePeer {
  id: string
  username: string
  team?: boolean
  party?: boolean
}

export interface VoiceContext {
  kind: 'party' | 'match' | 'partner'
  id: string
}

export type VoiceSignalType = 'offer' | 'answer' | 'ice'

export type PlayerReportReason =
  'CHEATING' | 'GRIEFING' | 'TOXIC_COMMUNICATION' | 'AFK_THROWING' | 'OTHER'

export interface VoiceIceServer {
  urls: string | string[]
  username?: string
  credential?: string
}

export interface MatchmakingMap {
  id: string
  displayName: string
  game: string
  previewUrl: string | null
  feedbackEnabled: boolean
  supportedModes: MatchmakingMode[]
  webModes: MatchmakingMode[]
  customModes: ServerCustomGameMode[]
}

export interface MatchmakingMapCatalog {
  maps: MatchmakingMap[]
  customModes: ServerCustomGameMode[]
  modeOrder: MatchmakingMode[]
  modeNames: MatchmakingModeNames
}

export interface MatchmakingNode {
  id: string
  region: string
  publicApiUrl: string
  latencyProbe?: {
    host: string
    port: number
  }
  capacity: number
  activeConnections: number
  activeMatches: number
  available: boolean
  playWindow?: {
    timeZone: string
    startsAt: string
    endsAt: string
    bonusPoints: number
  } | null
  latencyMs?: number | null
  /** The community that hosts this server, when one does. Set by the backend. */
  communityId?: string | null
  /**
   * Set by the client: this server is hosted by the player's own community, so automatic
   * selection prefers it over a nearer one while it is up. A manual choice still wins.
   */
  communityPreferred?: boolean
}

/** Marks the servers hosted by the player's community. */
export function markCommunityNodes<T extends MatchmakingNode>(
  nodes: T[],
  communityId: string | null
): T[] {
  return nodes.map((node) => ({
    ...node,
    communityPreferred: communityId !== null && node.communityId === communityId
  }))
}

/** Orders automatic candidates: the community's own servers first, then by ping. */
export function compareAutomaticNodes(
  left: Pick<MatchmakingNode, 'communityPreferred'>,
  leftLatency: number,
  right: Pick<MatchmakingNode, 'communityPreferred'>,
  rightLatency: number
): number {
  return (
    Number(right.communityPreferred === true) - Number(left.communityPreferred === true) ||
    (leftLatency === rightLatency ? 0 : leftLatency - rightLatency)
  )
}

export interface MatchmakingPreferences {
  selectedNodeId: string | null
  allowRegionExpansion: boolean
}

export type PartyChatNotificationCode =
  | 'MEMBER_CONNECTED'
  | 'MEMBER_DISCONNECTED'
  | 'MEMBER_RECONNECTED'
  | 'MEMBER_JOINED'
  | 'MEMBER_LEFT'
  | 'MEMBER_INACTIVE'
  | 'PARTY_DISBANDED'
  | 'INVITATION_SENT'
  | 'INVITATION_DECLINED'
  | 'QUEUE_JOINED'
  | 'QUEUE_LEFT'
  | 'MATCH_FOUND'
  | 'MATCH_READY'
  | 'MATCH_COUNTDOWN'
  | 'MATCH_SERVER'
  | 'MATCH_CANCELLED'

export type PartyChatEvent =
  | {
      type: 'party_chat_message'
      id: string
      partyId: string
      sender: { id: string; username: string }
      message: string
      sentAt: string
    }
  | {
      type: 'party_chat_notification'
      id: string
      partyId: string
      code: PartyChatNotificationCode
      message: string
      sentAt: string
    }

export type GlobalChatLanguage = string
export type GlobalChatScope = 'global' | 'language'

export interface GlobalChatMessage {
  type: 'global_chat_message'
  id: string
  scope: GlobalChatScope
  language?: GlobalChatLanguage
  sender: { id: string; username: string }
  message: string
  sentAt: string
}

export interface GlobalChatHistory {
  type: 'global_chat_history'
  scope: GlobalChatScope
  language?: GlobalChatLanguage
  messages: GlobalChatMessage[]
}

export interface GlobalChatMessageDeleted {
  type: 'global_chat_message_deleted'
  id: string
  scope: GlobalChatScope
  language?: GlobalChatLanguage
}

export type MatchmakingSearchStage = 'LOCAL' | 'EXPANDED' | 'BOT_FILL'

export type MatchmakingServerMessage = { whileQueued?: boolean } & (
  | { type: 'connected'; authenticated: false }
  | {
      type: 'server_restarting'
      message: string
      restartInMs: number
      retryAfterMs: number
    }
  | { type: 'authenticated'; player: QueuedPlayer; serverNow?: string }
  | {
      type: 'voice_session'
      context: VoiceContext
      peers: VoicePeer[]
      iceServers: VoiceIceServer[]
      iceTransportPolicy: 'all' | 'relay'
    }
  | { type: 'voice_peer_joined'; context: VoiceContext; peer: VoicePeer }
  | { type: 'voice_peer_left'; context: VoiceContext; playerId: string }
  | {
      type: 'voice_signal'
      context: VoiceContext
      fromPlayerId: string
      signalType: VoiceSignalType
      signal: string
    }
  | {
      type: 'queue_joined'
      requeuedFromMatchId?: string
      mode: MatchmakingMode
      mapIds: string[]
      region: string
      allowRegionExpansion: boolean
      queuedAt?: string
      autoFillAt?: string
      botFillOptInAvailableAt?: string
      botFillOptIn?: boolean
      searchStage?: MatchmakingSearchStage
    }
  | {
      type: 'queue_status'
      mode: MatchmakingMode
      mapIds: string[]
      queuedPlayers: number
      onlinePlayers?: number
      playersRequired: number
      position: number
      region: string
      allowRegionExpansion: boolean
      queuedAt?: string
      autoFillAt?: string
      botFillOptInAvailableAt?: string
      botFillOptIn?: boolean
      searchStage?: MatchmakingSearchStage
    }
  | {
      type: 'queue_left'
      mode: MatchmakingMode
      mapIds: string[]
      reason?: QueueLeftReason
      queueEntryId?: string
    }
  | { type: 'party_invitation_received' }
  | { type: 'party_updated' }
  | { type: 'party_disbanded' }
  | { type: 'friend_request_received' }
  | { type: 'friends_updated' }
  | { type: 'skin_gift_available'; giftId: string }
  | { type: 'friend_chat_message'; message: FriendChatMessage }
  | { type: 'chat_announcement'; announcement: ChatAnnouncement }
  | { type: 'party_presence_ping'; nonce: string }
  | PartyChatEvent
  | GlobalChatMessage
  | GlobalChatHistory
  | GlobalChatMessageDeleted
  | {
      type: 'match_found'
      isCustomRoom?: boolean
      matchId: string
      mode: MatchmakingMode
      mapId: string
      region: string
      hostApiUrl: string
      teams: { teamA: QueuedPlayer[]; teamB: QueuedPlayer[] }
    }
  | {
      type: 'match_roster'
      isCustomRoom?: boolean
      /** A drop-in game: the player may leave it while it is in warmup. */
      dropIn?: boolean
      /** The community command that starts the warmup, besides /startearly. */
      readyCommand?: string
      warmupPhase?: 'WARMUP' | 'STARTING' | 'LIVE'
      ratingMultiplier?: 0.5 | 1
      matchId: string
      mode: MatchmakingMode
      mapId: string
      region: string
      hostApiUrl: string
      teams: { teamA: QueuedPlayer[]; teamB: QueuedPlayer[] }
    }
  | {
      type: 'match_ready_check'
      matchId: string
      deadline: string
      declineAvailableAt?: string
      serverNow?: string
      acceptedPlayerIds: string[]
      playersRequired: number
      /** Drop-in players the server accepts for: hide Accept and accept at once. */
      autoAcceptPlayerIds?: string[]
    }
  | {
      type: 'match_ready_updated'
      matchId: string
      acceptedPlayerIds: string[]
      playersRequired: number
    }
  | { type: 'match_countdown'; matchId: string; secondsRemaining: number }
  | { type: 'match_server_starting'; matchId: string }
  | {
      type: 'match_connect'
      identityMatchId?: string
      matchId: string
      host: string
      port: number
      password: string
      /** CS 1.3 only: the folder name the match server advertises to WON clients. */
      gameDirectory?: 'cstrike' | 'cstrk13'
      joinToken: string
    }
  | {
      type: 'match_cancelled'
      matchId: string
      reason:
        | 'PLAYER_DECLINED'
        | 'PLAYER_NOT_READY'
        | 'SERVER_START_FAILED'
        | 'PLAYER_DID_NOT_CONNECT'
        | 'CUSTOM_ROOM_EMPTY'
      serverCrashed?: boolean
      pCashRefunded?: number
      connectionFailed?: boolean
      readyCheckFailed?: boolean
      message: string
    }
  | {
      type: 'match_finished'
      isCustomRoom?: boolean
      publicFfa?: boolean
      matchId: string
      mode: MatchmakingMode
      mapId: string
      teams: { teamA: QueuedPlayer[]; teamB: QueuedPlayer[] }
      winner: 1 | 2
      afkForfeits?: string[]
      winnerPlayerId?: string
      teamAScore: number
      teamBScore: number
      players: {
        id: string
        username: string
        isBot?: boolean
        kills: number
        deaths: number
        assists: number
        headshots: number
        damage: number
        headshotPercent: number
        adr: number
        mmrBefore: number
        mmrAfter: number
        mmrChange: number
      }[]
      rewards?: MatchRewardSummary
      profileXp?: ProfileXpAward
    }
  | { type: 'game_process_exited'; matchId: string; code: number | null; signal: string | null }
  | { type: 'error'; code: string; message: string }
  | { type: 'pong'; serverNow?: string }
)

export type MatchmakingEvent = { whileQueued?: boolean } & (
  | MatchmakingServerMessage
  | ({ type: 'game_launch_progress' } & GameLaunchProgress)
  | { type: 'clock_sync'; serverNow: string }
  | {
      type: 'match_assets_progress'
      matchId: string
      status: 'checking' | 'downloading' | 'ready' | 'fastdl'
      completedFiles: number
      totalFiles: number
    }
  | {
      type: 'skin_assets_sync_progress'
      status: 'syncing' | 'ready' | 'error'
      completedFiles: number
      totalFiles: number
      currentFile?: string
      message?: string
    }
  | { type: 'connection_endpoint'; apiUrl: string | null; websocketUrl: string }
  | {
      type: 'connection_state'
      state: 'connecting' | 'reconnecting' | 'disconnected' | 'handoff'
    }
)

export interface MatchmakingApi {
  checkLocalLauncher?(
    target?: 'electron' | 'rust'
  ): Promise<'electron' | 'rust' | 'outdated-electron' | 'outdated-rust' | null>
  nativeHelperSettings?(request: NativeHelperSettingsRequest): Promise<NativeHelperSettings>
  nativeHelperReadiness?(): Promise<NativeHelperReadiness>
  nativeHelperPresence?(activity: NativeHelperPresence | null): Promise<NativeHelperPresenceStatus>
  createNativeHelperSetup?(): Promise<{ checkUrl: string; expiresAt: string }>
  waitForNativeHelperSetup?(setup: {
    checkUrl: string
    expiresAt: string
  }): Promise<'rust' | 'outdated-rust' | null>
  cancelNativeHelperSetup?(): void
  cachedLocalLauncherStatus?(): 'electron' | 'rust' | 'outdated-electron' | 'outdated-rust' | null
  joinWarmup(mode: MatchmakingMode, mapIds: string | string[]): Promise<void>
  leaveWarmup(): Promise<void>
  leaveFfa(matchId: string): Promise<void>
  leaveDropIn(matchId: string): Promise<void>
  connect(): Promise<void>
  getNodes(): Promise<MatchmakingNode[]>
  getOnlinePlayers(): Promise<number>
  getActivity(regions?: string[]): Promise<MatchmakingActivity>
  selectNode(nodeId: string | null): Promise<MatchmakingPreferences>
  getPreferences(): Promise<MatchmakingPreferences>
  setAllowRegionExpansion(value: boolean): Promise<MatchmakingPreferences>
  joinQueue(
    mode: MatchmakingMode,
    mapIds: string[],
    allowRegionExpansion: boolean,
    preferredRegion?: string | null,
    eligibleRegions?: string[],
    /** The search was started from Play with Bots, so it plays in games with bots. */
    withBots?: boolean
  ): Promise<void>
  playWithBots(): Promise<void>
  leaveQueue(): Promise<void>
  getQueueStatus(): Promise<void>
  getMaps(): Promise<MatchmakingMapCatalog>
  respondReady(matchId: string, accepted: boolean): Promise<void>
  reconnectGame(matchId?: string): Promise<void>
  copyConnection(matchId: string): Promise<void>
  reportPlayer(
    matchId: string,
    targetPlayerId: string,
    reason: PlayerReportReason,
    description: string
  ): Promise<void>
  voiceJoin(context: VoiceContext): Promise<void>
  voiceLeave(): Promise<void>
  voiceSignal(targetPlayerId: string, signalType: VoiceSignalType, signal: string): Promise<void>
  onEvent(listener: (event: MatchmakingEvent) => void): () => void
}
