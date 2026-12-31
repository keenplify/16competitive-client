import {
  MAX_LIVE_PART_BYTES,
  MAX_LIVE_SHOT_BYTES,
  liveFeedPartUrl,
  liveFeedUrl,
  parseLiveGameStatus,
  type PicturedGame,
  type RecentGameList,
  parseLiveGame,
  parsePicturedGame,
  parseLiveGames,
  parseRecentGames,
  recentGamesPath,
  readLiveFeedPart
} from '../shared/live-watch'
import { readWebStockModel } from './web-stock-model'
import { readCustomScoreboard, saveCustomScoreboard } from './browser-scoreboard'
import { getPttKeys, PTT_KEYS_KEY } from './browser-ptt-keys'
import { parseVoicePttKeys } from '../shared/voice-ptt-keys'
import {
  caseId,
  parseCasePreview,
  parseCaseShop,
  parseCaseBalance,
  parseCasePurchase,
  parseCases,
  parseCaseReward
} from '../shared/cases'
import { allowedHelperApiOrigin, isMacWebPlay } from '../shared/web-helper-link'
import { parseGoldsrcCvars } from '../shared/goldsrc-cvars'
import { createWebDiagnosticReports } from './diagnostic-reports'
import { parseRewardInbox, validRewardIds } from '../shared/reward-inbox'
import { parseGameVersion, type GameVersion } from '../shared/game-version'
import { validateMusicBuy, parseMusicPurchase } from '../shared/music-kits'
import { parsePCashBetSnapshot, validateBetInput, validateBetMatchId } from '../shared/pcash-bets'
import { parseNativeVoicePreferences } from '../shared/native-voice'
import { validRedeemRewardDetails } from '../shared/redeem-codes'
import { createEarlyAssetSync } from '../shared/early-asset-sync'
import { parseStickerPurchase } from '../shared/stickers'
import {
  parseStickerSnapshot,
  stickerId,
  stickerUuid,
  stickerImagePath,
  validateStickerBuy
} from '../shared/stickers'
import { isSkinPreviewHiddenTextures } from '../shared/skin-preview-hidden-textures'
import { isSkinPreviewAudio } from '../shared/skin-preview-audio'
import { isSkinPreviewRotation } from '../shared/skin-preview-rotation'
import {
  musicKitLogoUrls,
  parseMusicKits,
  validateMusicTeam,
  validateMusicKitId,
  validateMusicEvent
} from '../shared/music-kits'
import { customGameInstallationHeaders } from './custom-game-installation'
import { partnerAssetPath } from './partner-runtime'
import { loadBrowserCommunityDirectory } from './partner-community-context'
import { saveBrowserCrosshair } from './crosshair-settings'
import { loadCustomGameList } from '../shared/custom-game-list'
import { parseCustomGameBetting } from '../shared/custom-game-bets'
import {
  parseCommunityJoin,
  parseCommunityLeave,
  parseCommunityOwnerSettings,
  validateCommunityJoin,
  validateCommunityUpdate,
  communityUpdateBody,
  validateServerImageUpload,
  parseServerImageUpload
} from '../shared/community-directory'
import { parsePartnerLaunchTicket, partnerLaunchArguments } from '../shared/partner-launch'
import { isPlayerProfile } from '../shared/player-profile-validation'
import {
  parseCommunityTransfer,
  parseCommunityDecision,
  parseServerLink,
  validateCommunityDecision,
  validateServerLinkCode
} from '../shared/community-membership'
import {
  parsePartnerLaunchGroup,
  parsePartnerPresence,
  parsePartnerServerStatuses
} from '../shared/partner-community'
import {
  parseCommunityHistory,
  parseCommunityMessage,
  parseCommunityMembers,
  communityMembersPath
} from '../shared/partner-community'
import { getBrowserPartnerId } from './partner-attribution'
import { DEFAULT_PLAYER_PING_KEY } from '../shared/player-ping'
import {
  usesStandaloneMacHelper,
  preferredLocalLauncher,
  onNativeDiscordJoin,
  nativeHelperSettings,
  readNativeModel,
  readNativeReplayFile,
  nativeDeviceStatus,
  nativeNextClient,
  onNativeInstallerProgress,
  cancelNativeInstaller,
  menuFix,
  onNativeAssetSync,
  nativeAssetStatus,
  syncNativeAssets,
  nativeDiagnosticLogs,
  nativeCompatibilityPreview,
  nativeCompatibilityUpload,
  launchPartnerWithNativeHelper,
  watchDemoWithNativeHelper
} from './local-play'
import type {
  NativeHelperSettings,
  NativeHelperSettingsRequest
} from '../shared/native-helper-settings'
import type { DailyQuestSnapshot } from '../shared/daily-quests'
import { parseMatchStanding } from '../shared/leaderboard'
import {
  isMmrHistoryPlayerIds,
  isMmrHistoryRange,
  mmrHistoryExportPath,
  mmrHistoryFile,
  mmrHistoryPath,
  parseMmrHistory,
  parseMmrHistoryAccess
} from '../shared/mmr-history'
import type { FriendChatMessage, FriendSearchResult, FriendsSnapshot } from '../shared/friends'
import type { GameSettings, SkinAssetSyncProgress } from '../shared/game-settings'
import { DEFAULT_CROSSHAIR, parseNativeCrosshairConfig } from '../shared/crosshair'
import type {
  FeaturedRankedLadder,
  LeaderboardEntry,
  TopMmrLeaderboard
} from '../shared/leaderboard'
import type {
  MatchHistoryEntry,
  MatchSummary,
  MatchSurveyStatus,
  MatchSurveySubmission,
  PendingMatchSurvey,
  PlayerProfile
} from '../shared/match-history'
import { parseNewsVisibility, type NewsPost } from '../shared/news'
import {
  validateOperationStickerRewards,
  type Operation,
  type OperationSnapshot,
  type OperationViewedResult
} from '../shared/operations'
import type {
  Party,
  PartyInvitationResponse,
  PartyLeaveResponse,
  PendingPartyInvitation,
  SentPartyInvitation
} from '../shared/party'
import type { RedeemCodeResponse } from '../shared/redeem-codes'
import type { CustomGameChatMessage, CustomGameRoom, CustomGamesApi } from '../shared/custom-games'
import { isCustomGameChatMessage } from '../shared/custom-games'
import { parsePartnerBranding } from '../shared/partner-branding'
import {
  parsePaymentOrder,
  parseManualOrder,
  validateTransferDetails,
  parsePaymentSnapshot,
  validatePaymentAmount,
  validateLocalMinor,
  validatePaymentId
} from '../shared/payments'
import {
  parseWithdrawalHistory,
  parseWithdrawalOptions,
  parseWithdrawalResult,
  validateCreateWithdrawal
} from '../shared/withdrawals'
import { isSkinPreviewImageFields, withSkinPreviewImageUrl } from '../shared/skins'
import type {
  LobbyLoadout,
  OwnedSkin,
  Skin,
  SkinCurrency,
  SkinGift,
  SkinGiftChoice,
  SkinResaleQuote,
  SkinResaleResult,
  UnlockResult
} from '../shared/skins'
import bundledAwpModelUrl from '../../resources/web-models/p_awp.mdl?url'
import bundledDeagleModelUrl from '../../resources/web-models/p_deagle.mdl?url'
import bundledMp5ModelUrl from '../../resources/web-models/p_mp5.mdl?url'
import bundledM4a1ModelUrl from '../../resources/web-models/p_m4a1.mdl?url'
import bundledAk47ModelUrl from '../../resources/web-models/p_ak47.mdl?url'
import { browserAuthApi, readCachedSession } from './browser-auth'
import {
  readSavedWebReplay,
  saveWebReplay,
  savedWebGameStorage,
  savedWebReplayIds,
  setWebReplayStorage,
  webReplayStorageStatus
} from './replay-store'
import { createSavedGames } from '../shared/saved-games'
import { browserMatchmakingApi, browserPartyRealtime, navigateToNode } from './browser-matchmaking'
import {
  authenticatedHeaders,
  currentApiOrigin,
  getWebSessionToken,
  requestArrayBuffer,
  requestJson
} from './browser-session'
import { fetchDemoOnWeb, watchDemoOnWeb } from './match-demo'
import {
  MAX_REPLAY_FILE_BYTES,
  VIEWER_DEMO_PROTOCOLS,
  demoNetProtocol,
  readReplayHud,
  replayFileKey,
  replayHudUrl,
  replayServerFilePath,
  type ReplayDemo,
  type ReplayGame
} from '../shared/replay-viewer'

const runtimeWindow = window as Window & { __SIXTEEN_COMPETITIVE_WEB__?: boolean }
runtimeWindow.__SIXTEEN_COMPETITIVE_WEB__ = true

const thumbnailCache = new Map<string, ArrayBuffer>()

const bundledModels: Record<string, string> = {
  'p_ak47.mdl': bundledAk47ModelUrl,
  'p_m4a1.mdl': bundledM4a1ModelUrl,
  'p_awp.mdl': bundledAwpModelUrl,
  'p_deagle.mdl': bundledDeagleModelUrl,
  'p_mp5.mdl': bundledMp5ModelUrl
}
const previewPaths = new Map<string, string>()
let previewImageAccess: { token: string; allowed: Promise<boolean> } | null = null
let previewAccount: string | null = null
const rememberPreviewPaths = (items: Skin[]): void => {
  const token = getWebSessionToken()
  if (previewAccount !== token) {
    previewPaths.clear()
    previewAccount = token
  }
  for (const skin of items) {
    if (skin.playerModelPath) previewPaths.set(skin.id, skin.playerModelPath)
    if (skin.viewModelPath) previewPaths.set(`${skin.id}-view`, skin.viewModelPath)
  }
}

const browserSettings = (): GameSettings => {
  const [team, party] = getPttKeys()
  return {
    display: { resolution: 'current', widescreen: true },
    currentDisplayResolution: { width: 1920, height: 1080 },
    cs16ExecutablePath: 'steam://run/10',
    cs16FolderPath: null,
    configFilePath: 'Browser / Steam',
    voicePttKey: team,
    voicePttKeys: [team, party],
    customScoreboardEnabled: isMacWebPlay() ? readCustomScoreboard() : undefined,
    playerPingKey: DEFAULT_PLAYER_PING_KEY,
    crosshair: DEFAULT_CROSSHAIR,
    nextClientDetected: false,
    nextClientIntegrationEnabled:
      usesStandaloneMacHelper() && preferredLocalLauncher() === 'electron',
    nextClientIntegrationDisabledReason: null,
    fastSwitchEnabled: true,
    fastSwitchManaged: false,
    lightweightHud: true,
    killCardsEnabled: false,
    setupCompleted: true,
    setupMode: null,
    clientType: 'steam',
    platform: 'other'
  }
}

/** The account whose saved replays are read and written. */
const savedFor = (): string | null => readCachedSession()?.player.id ?? null
const recentPage = async (before: string | null, limit?: number): Promise<RecentGameList> =>
  parseRecentGames(await authenticatedGet<unknown>(recentGamesPath(before, limit)))
/** The Watch list's record of the replays saved in this browser. */
const savedGames = createSavedGames(savedWebGameStorage, recentPage)
const notKept = (error: unknown): void =>
  console.warn('[LiveWatch] Could not keep a saved match for the Watch list', error)

/**
 * The node each replay downloaded in this session came from; it keeps the match's
 * pictures. Without an account the download also brings a pass for a few frames.
 */
const replayNodes = new Map<string, { origin: string; pass: string | null; framesLeft: number }>()
/** How many frames one pass allows; the service counts them too. */
const PASS_FRAMES = 3

/** A request to the node that records a live game, about its card. */
const liveCardRequest = (
  game: PicturedGame,
  leaf: 'status' | 'shot',
  init: RequestInit = {},
  pass: string | null = null
): Promise<Response> => {
  const parsed = parsePicturedGame(game)
  if (!parsed) throw new Error('LIVE_WATCH_UNAVAILABLE')
  const url = liveFeedUrl(parsed, leaf, currentApiOrigin(), (origin) =>
    Boolean(allowedHelperApiOrigin(origin))
  )
  if (pass) url.searchParams.set('pass', pass)
  return fetch(url, {
    ...init,
    headers: authenticatedHeaders(init.headers),
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(15_000)
  })
}

const authenticatedGet = <T>(path: string): Promise<T> =>
  requestJson<T>(path, { authenticated: true })

const earlyHelperAssetSync = createEarlyAssetSync()
async function webHelperSettings(
  request: NativeHelperSettingsRequest
): Promise<NativeHelperSettings> {
  const settings = await nativeHelperSettings(request)
  if (request.action === 'choose' || request.action === 'select') {
    const folder = request.game === 'cs13' ? settings.cs13FolderPath : settings.cs16FolderPath
    void earlyHelperAssetSync(folder && `${request.game}:${folder}`, getWebSessionToken(), () =>
      syncNativeAssets('download', request.game)
    ).catch((error: unknown) =>
      console.warn('[GameSettings] early helper asset sync failed', error)
    )
  }
  return settings
}

let lastHelperSettings: { accountToken: string | null; settings: GameSettings } | null = null

function helperGameSettings(settings: NativeHelperSettings): GameSettings {
  const result: GameSettings = {
    ...browserSettings(),
    cs16FolderPath: settings.cs16FolderPath,
    platform: settings.platform,
    cs16ExecutablePath: settings.cs16FolderPath,
    display: settings.display,
    currentDisplayResolution: settings.currentDisplayResolution,
    playerPingKey: settings.playerPingKey,
    voicePttKeys: settings.voicePttKeys,
    voicePttKey: settings.voicePttKeys[0],
    crosshair: settings.crosshairConfig
      ? parseNativeCrosshairConfig(settings.crosshairConfig)
      : DEFAULT_CROSSHAIR,
    nextClientIntegrationEnabled: settings.enhancementsEnabled,
    nextClientDetected: settings.nextClientDetected,
    fastSwitchEnabled: settings.fastSwitchEnabled,
    fastSwitchManaged: true,
    customScoreboardEnabled: settings.customScoreboardEnabled,
    lightweightHud: settings.lightweightHud,
    killCardsEnabled: settings.killCardsEnabled
  }
  lastHelperSettings = { accountToken: getWebSessionToken(), settings: result }
  return result
}

async function saveHelperPreferences(update: Partial<NativeHelperSettings>): Promise<GameSettings> {
  const current = await nativeHelperSettings({ action: 'get' })
  const values = { ...current, ...update }
  const settings = {
    display: values.display,
    currentDisplayResolution: values.currentDisplayResolution,
    fastSwitchEnabled: values.fastSwitchEnabled,
    enhancementsEnabled: values.enhancementsEnabled,
    customScoreboardEnabled: values.customScoreboardEnabled,
    lightweightHud: values.lightweightHud,
    killCardsEnabled: values.killCardsEnabled,
    crosshairConfig: values.crosshairConfig,
    playerPingKey: values.playerPingKey,
    voice: values.voice,
    voicePttKeys: values.voicePttKeys
  }
  return helperGameSettings(await nativeHelperSettings({ action: 'save', settings }))
}

const jsonPost = <T>(path: string, body?: unknown): Promise<T> =>
  requestJson<T>(path, {
    authenticated: true,
    init: {
      method: 'POST',
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    }
  })

async function browserGoldsrcCvars(
  cvars?: Record<string, number>
): Promise<Record<string, number>> {
  const token = getWebSessionToken()
  const nodes = await browserMatchmakingApi.getNodes()
  const { selectedNodeId } = await browserMatchmakingApi.getPreferences()
  const healthy = nodes.filter(
    (node) =>
      node.available &&
      node.latencyMs != null &&
      (node.publicApiUrl === currentApiOrigin() || allowedHelperApiOrigin(node.publicApiUrl))
  )
  healthy.sort(
    (a, b) =>
      Number(b.id === selectedNodeId) - Number(a.id === selectedNodeId) ||
      a.latencyMs! - b.latencyMs!
  )
  if (getWebSessionToken() !== token) throw new Error('ACCOUNT_CHANGED')
  const result = await requestJson<{ cvars: unknown }>('/auth/goldsrc-cvars/', {
    authenticated: true,
    baseUrl: healthy[0]?.publicApiUrl ?? currentApiOrigin(),
    init: cvars
      ? { method: 'PUT', body: JSON.stringify({ cvars: parseGoldsrcCvars(cvars) }) }
      : undefined
  })
  if (getWebSessionToken() !== token) throw new Error('ACCOUNT_CHANGED')
  return parseGoldsrcCvars(result.cvars)
}

async function customGameRequest<T>(
  path: string,
  options: Parameters<typeof requestJson>[1] = {}
): Promise<T> {
  const accountToken = getWebSessionToken()
  const installationHeaders =
    preferredLocalLauncher() === 'rust'
      ? await customGameInstallationHeaders(() => nativeHelperSettings({ action: 'get' }))
      : { 'x-cs13-installed': 'false' }
  if (getWebSessionToken() !== accountToken) throw new Error('Session changed.')
  const headers = new Headers(options.init?.headers)
  for (const [key, value] of Object.entries(installationHeaders)) headers.set(key, value)
  return requestJson<T>(path, { ...options, init: { ...options.init, headers } })
}

const customGames: CustomGamesApi = {
  async list(selectedNodeId) {
    const nodes = await browserMatchmakingApi.getNodes()
    return loadCustomGameList(nodes, selectedNodeId, async (node) => {
      const result = await customGameRequest<{ rooms: CustomGameRoom[]; betting?: unknown }>(
        '/custom-games',
        {
          authenticated: true,
          baseUrl: node.publicApiUrl,
          clearOnUnauthorized: false
        }
      )
      if (!Array.isArray(result.rooms)) {
        throw new Error('The custom game server returned an invalid room list')
      }
      return {
        rooms: result.rooms,
        betting: parseCustomGameBetting(result.betting === undefined ? null : result.betting)
      }
    })
  },
  async mine(host) {
    return (
      await customGameRequest<{ room: CustomGameRoom | null }>('/custom-games/mine', {
        authenticated: true,
        baseUrl: host
      })
    ).room
  },
  async getChatHistory(roomId, host) {
    const result = await customGameRequest<{ messages: CustomGameChatMessage[] }>(
      `/custom-games/${encodeURIComponent(roomId)}/messages`,
      { authenticated: true, baseUrl: host }
    )
    if (
      !Array.isArray(result.messages) ||
      !result.messages.every((entry) => isCustomGameChatMessage(entry) && entry.roomId === roomId)
    ) {
      throw new Error('The custom game server returned invalid chat messages')
    }
    return result.messages
  },
  async sendChatMessage(roomId, message, host) {
    const result = await customGameRequest<{ message: CustomGameChatMessage }>(
      `/custom-games/${encodeURIComponent(roomId)}/messages`,
      {
        authenticated: true,
        baseUrl: host,
        init: { method: 'POST', body: JSON.stringify({ message }) }
      }
    )
    if (!isCustomGameChatMessage(result.message) || result.message.roomId !== roomId) {
      throw new Error('The custom game server returned an invalid chat message')
    }
    return result.message
  },
  async create(settings) {
    const [nodes, preferences] = await Promise.all([
      browserMatchmakingApi.getNodes(),
      browserMatchmakingApi.getPreferences()
    ])
    const available = nodes.filter((node) => node.available)
    const latency = (node: (typeof nodes)[number]): number =>
      typeof node.latencyMs === 'number' && Number.isFinite(node.latencyMs)
        ? node.latencyMs
        : Infinity
    const target = preferences.selectedNodeId
      ? available.find((node) => node.id === preferences.selectedNodeId)
      : available.sort((left, right) => latency(left) - latency(right))[0]
    if (!target) throw new Error('No custom game server is available for your selection.')
    if (settings.requirePguard) {
      const info = await requestJson<{ protocol: number }>('/auth/anti-cheat/pguard/protocol', {
        baseUrl: target.publicApiUrl
      })
      if (info.protocol !== 1) throw new Error('PGUARD_UNAVAILABLE')
    }
    const result = await customGameRequest<{ room: CustomGameRoom }>('/custom-games', {
      authenticated: true,
      baseUrl: target.publicApiUrl,
      init: { method: 'POST', body: JSON.stringify(settings) }
    })
    if (new URL(target.publicApiUrl).origin !== window.location.origin) {
      await navigateToNode(target.publicApiUrl, preferences.selectedNodeId, 'custom')
    }
    return result.room
  },
  async update(roomId, settings, host) {
    if (settings.requirePguard) {
      const info = await requestJson<{ protocol: number }>('/auth/anti-cheat/pguard/protocol', {
        baseUrl: host
      })
      if (info.protocol !== 1) throw new Error('PGUARD_UNAVAILABLE')
    }
    return (
      await customGameRequest<{ room: CustomGameRoom }>(
        `/custom-games/${encodeURIComponent(roomId)}`,
        {
          authenticated: true,
          baseUrl: host,
          init: { method: 'PATCH', body: JSON.stringify(settings) }
        }
      )
    ).room
  },
  async join(roomId, password, host) {
    const result = await customGameRequest<{ room: CustomGameRoom }>(
      `/custom-games/${encodeURIComponent(roomId)}/join`,
      {
        authenticated: true,
        baseUrl: host,
        init: { method: 'POST', body: JSON.stringify({ password }) }
      }
    )
    if (host && new URL(host).origin !== window.location.origin) {
      const preferences = await browserMatchmakingApi.getPreferences()
      await navigateToNode(host, preferences.selectedNodeId, 'custom')
    }
    return result.room
  },
  async leave(roomId, host) {
    return (
      await customGameRequest<{ room: CustomGameRoom | null }>(
        `/custom-games/${encodeURIComponent(roomId)}/leave`,
        { authenticated: true, baseUrl: host, init: { method: 'POST' } }
      )
    ).room
  },
  async start(roomId, host) {
    return (
      await customGameRequest<{ room: CustomGameRoom }>(
        `/custom-games/${encodeURIComponent(roomId)}/start`,
        {
          authenticated: true,
          baseUrl: host,
          init: { method: 'POST' }
        }
      )
    ).room
  },
  async addBot(roomId, host) {
    return (
      await customGameRequest<{ room: CustomGameRoom }>(
        `/custom-games/${encodeURIComponent(roomId)}/bots`,
        {
          authenticated: true,
          baseUrl: host,
          init: { method: 'POST' }
        }
      )
    ).room
  },
  async setTeamCapacity(roomId, team, capacity, host) {
    return (
      await customGameRequest<{ room: CustomGameRoom }>(
        `/custom-games/${encodeURIComponent(roomId)}/team-capacity`,
        {
          authenticated: true,
          baseUrl: host,
          init: { method: 'PATCH', body: JSON.stringify({ team, capacity }) }
        }
      )
    ).room
  },
  async setBotDifficulty(roomId, playerId, difficulty, host) {
    return (
      await customGameRequest<{ room: CustomGameRoom }>(
        `/custom-games/${encodeURIComponent(roomId)}/members/${encodeURIComponent(playerId)}/difficulty`,
        {
          authenticated: true,
          baseUrl: host,
          init: { method: 'PATCH', body: JSON.stringify({ difficulty }) }
        }
      )
    ).room
  },
  async moveMember(roomId, playerId, team, host) {
    return (
      await customGameRequest<{ room: CustomGameRoom }>(
        `/custom-games/${encodeURIComponent(roomId)}/members/${encodeURIComponent(playerId)}/team`,
        {
          authenticated: true,
          baseUrl: host,
          init: { method: 'PATCH', body: JSON.stringify({ team }) }
        }
      )
    ).room
  },
  async moveServer(roomId, targetNodeId, host) {
    return (
      await customGameRequest<{ room: CustomGameRoom }>(
        `/custom-games/${encodeURIComponent(roomId)}/move`,
        {
          authenticated: true,
          baseUrl: host,
          init: { method: 'POST', body: JSON.stringify({ targetNodeId }) }
        }
      )
    ).room
  },
  async kick(roomId, playerId, host) {
    return (
      await customGameRequest<{ room: CustomGameRoom | null }>(
        `/custom-games/${encodeURIComponent(roomId)}/members/${encodeURIComponent(playerId)}`,
        { authenticated: true, baseUrl: host, init: { method: 'DELETE' } }
      )
    ).room
  }
}

const friends = {
  async list(): Promise<FriendsSnapshot> {
    const body = await authenticatedGet<FriendsSnapshot>('/friends')
    return body
  },
  async search(query: string): Promise<FriendSearchResult[]> {
    const body = await authenticatedGet<{ players: FriendSearchResult[] }>(
      `/friends/search?query=${encodeURIComponent(query.trim())}`
    )
    return body.players
  },
  async request(playerId: string): Promise<void> {
    await jsonPost('/friends/requests', { playerId })
  },
  async accept(requestId: string): Promise<void> {
    await jsonPost(`/friends/requests/${requestId}/accept`)
  },
  async discard(requestId: string): Promise<void> {
    await requestJson(`/friends/requests/${requestId}`, {
      authenticated: true,
      init: { method: 'DELETE' }
    })
  },
  async remove(playerId: string): Promise<void> {
    await requestJson(`/friends/${playerId}`, {
      authenticated: true,
      init: { method: 'DELETE' }
    })
  },
  async getChatHistory(playerId: string): Promise<FriendChatMessage[]> {
    const body = await authenticatedGet<{ messages: FriendChatMessage[] }>(
      `/friends/${playerId}/messages`
    )
    return body.messages
  },
  async announce(message: string, requestId: string): Promise<void> {
    await jsonPost('/friends/announce', { message, requestId })
  },
  async sendChatMessage(playerId: string, message: string): Promise<FriendChatMessage> {
    const body = await jsonPost<{ message: FriendChatMessage }>(`/friends/${playerId}/messages`, {
      message: message.trim()
    })
    return body.message
  },
  async requestAttention(): Promise<void> {
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('1.6 Competitive', { body: 'You have a new message.' })
    }
  }
}

const party = {
  async get(): Promise<Party | null> {
    const body = await authenticatedGet<{ party: Party | null }>('/party')
    return body.party
  },
  async getInvitations(): Promise<PendingPartyInvitation[]> {
    const body = await authenticatedGet<{ invitations: PendingPartyInvitation[] }>(
      '/party/invitations'
    )
    return body.invitations
  },
  async invite(username: string): Promise<SentPartyInvitation> {
    return jsonPost('/party/invitations', { username })
  },
  async respond(
    invitationId: string,
    decision: 'accept' | 'decline'
  ): Promise<PartyInvitationResponse> {
    return jsonPost(`/party/invitations/${invitationId}/${decision}`)
  },
  async leave(): Promise<PartyLeaveResponse> {
    return jsonPost('/party/leave')
  },
  sendMessage: browserPartyRealtime.sendMessage,
  sendGlobalMessage: browserPartyRealtime.sendGlobalMessage,
  setGlobalChatLanguage: browserPartyRealtime.setGlobalChatLanguage,
  onDiscordJoinResult: onNativeDiscordJoin
}

const skins = {
  async payments() {
    return parsePaymentSnapshot(await authenticatedGet('/payments/p-cash'))
  },
  async withdrawalOptions() {
    return parseWithdrawalOptions(await authenticatedGet('/withdrawals/options'))
  },
  async withdrawalHistory() {
    return parseWithdrawalHistory(await authenticatedGet('/withdrawals'))
  },
  async createWithdrawal(input: import('../shared/withdrawals').CreateWithdrawalInput) {
    return parseWithdrawalResult(await jsonPost('/withdrawals', validateCreateWithdrawal(input)))
  },
  async createManualPayment(
    requestId: string,
    methodId: string,
    amount: number,
    localMinor?: number
  ) {
    return parseManualOrder(
      await requestJson('/payments/manual', {
        authenticated: true,
        init: {
          method: 'POST',
          body: JSON.stringify({
            requestId: validatePaymentId(requestId),
            methodId: validatePaymentId(methodId),
            amount: validatePaymentAmount(amount),
            ...(localMinor == null ? {} : { localMinor: validateLocalMinor(localMinor) })
          })
        }
      })
    )
  },
  async submitManualPayment(id: string, senderName: string, reference: string) {
    return parseManualOrder(
      await requestJson(`/payments/manual/${validatePaymentId(id)}/submit`, {
        authenticated: true,
        init: {
          method: 'POST',
          body: JSON.stringify(validateTransferDetails(senderName, reference))
        }
      })
    )
  },
  async cancelManualPayment(id: string) {
    return parseManualOrder(
      await requestJson(`/payments/manual/${validatePaymentId(id)}/cancel`, {
        authenticated: true,
        init: { method: 'POST' }
      })
    )
  },
  async createPayment(
    requestId: string,
    amount: number,
    provider?: 'paymento' | 'paymongo' | 'polar'
  ) {
    // Reserve the tab during the user's click, before awaiting the API (popup blockers).
    const checkout = window.open('about:blank', '_blank')
    if (checkout) checkout.opener = null
    try {
      const order = parsePaymentOrder(
        await requestJson(
          provider === 'paymongo'
            ? '/payments/paymongo'
            : provider === 'polar'
              ? '/payments/polar'
              : '/payments/p-cash',
          {
            authenticated: true,
            timeoutMs: 25_000,
            init: {
              method: 'POST',
              body: JSON.stringify({
                requestId: validatePaymentId(requestId),
                amount: validatePaymentAmount(amount)
              })
            }
          }
        )
      )
      if (order.checkoutUrl && checkout && !checkout.closed)
        checkout.location.replace(order.checkoutUrl)
      else checkout?.close()
      return order
    } catch (error) {
      checkout?.close()
      throw error
    }
  },
  async refreshPayment(id: string, provider?: 'paymento' | 'paymongo' | 'polar') {
    return parsePaymentSnapshot(
      await requestJson(
        `/payments/${provider === 'paymongo' ? 'paymongo' : provider === 'polar' ? 'polar' : 'p-cash'}/${validatePaymentId(id)}/refresh`,
        {
          authenticated: true,
          timeoutMs: 25_000,
          init: { method: 'POST' }
        }
      )
    )
  },
  async stickers() {
    return parseStickerSnapshot(await authenticatedGet('/stickers'))
  },
  async stickerBuy(
    id: string,
    input: import('../shared/stickers').StickerBuy
  ): Promise<{ id: string }> {
    return parseStickerPurchase(
      await jsonPost(`/stickers/${stickerId(id)}/buy`, validateStickerBuy(input))
    )
  },
  async stickerRemove(id: string): Promise<void> {
    await jsonPost(`/stickers/items/${stickerUuid(id)}/remove`, {})
  },
  async stickerApply(
    id: string,
    weaponKey: string,
    projection: import('../shared/stickers').StickerProjection,
    gameVersion: GameVersion = 'cs16',
    sourceSha256?: string
  ): Promise<void> {
    await jsonPost(`/stickers/items/${stickerUuid(id)}/apply`, {
      weaponKey,
      projection,
      sourceSha256,
      gameVersion: parseGameVersion(gameVersion)
    })
  },
  async stickerImage(path: string): Promise<ArrayBuffer> {
    const key = stickerImagePath(path)
    const response = await fetch(new URL(`/fastdl/${key}`, currentApiOrigin()), {
      signal: AbortSignal.timeout(10000),
      redirect: 'error'
    })
    if (!response.ok || Number(response.headers.get('content-length')) > 2000000)
      throw new Error('STICKER_IMAGE_INVALID')
    const bytes = await response.arrayBuffer()
    if (bytes.byteLength > 2000000) throw new Error('STICKER_IMAGE_INVALID')
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
    if (hash !== key.split('/')[3]) throw new Error('STICKER_IMAGE_INVALID')
    return bytes
  },
  async musicMix(mix: import('../shared/music-kits').MusicMix) {
    const { parseMusicMix } = await import('../shared/music-kits')
    return musicKitLogoUrls(
      parseMusicKits(await jsonPost('/music-kits/mix', parseMusicMix(mix))),
      currentApiOrigin()
    )
  },
  async musicKits() {
    return musicKitLogoUrls(
      parseMusicKits(await authenticatedGet('/music-kits?cues=v2')),
      currentApiOrigin()
    )
  },
  async collections() {
    return parseCollections(await authenticatedGet('/skin-collections'))
  },
  async collection(id: string) {
    return parseCollectionDetail(
      await authenticatedGet(`/skin-collections/${validateCollectionId(id)}`)
    )
  },
  async collectionQuote(id: string, currency: import('../shared/skins').SkinCurrency) {
    return parseCollectionQuote(
      await authenticatedGet(
        `/skin-collections/${validateCollectionId(id)}/quote?currency=${validateCollectionCurrency(currency)}`
      )
    )
  },
  async collectionBuy(id: string, input: import('../shared/skin-collections').CollectionBuyInput) {
    return parseCollectionPurchase(
      await jsonPost(
        `/skin-collections/${validateCollectionId(id)}/buy`,
        validateCollectionBuy(input)
      )
    )
  },
  async musicBuy(
    id: string,
    expectedPrice: number,
    currency: 'POINTS' | 'P_CASH' = 'POINTS'
  ): Promise<{ points: number; pCash?: number }> {
    return parseMusicPurchase(
      await jsonPost(
        `/music-kits/${validateMusicKitId(id)}/buy`,
        validateMusicBuy(expectedPrice, currency)
      )
    )
  },
  async musicEquip(
    id: string | null,
    team: import('../shared/music-kits').MusicTeam
  ): Promise<void> {
    await jsonPost('/music-kits/equip', {
      id: id === null ? null : validateMusicKitId(id),
      team: validateMusicTeam(team)
    })
  },
  async musicPreview(
    id: string,
    event: import('../shared/music-kits').MusicEvent
  ): Promise<ArrayBuffer> {
    const bytes = await requestArrayBuffer(
      `/music-kits/${validateMusicKitId(id)}/preview?event=${validateMusicEvent(event)}`,
      { authenticated: true }
    )
    if (bytes.byteLength > 24 * 1024 * 1024) throw new Error('MUSIC_PREVIEW_FAILED')
    return bytes
  },
  async list(weaponKey?: string): Promise<Skin[]> {
    const data = await authenticatedGet<Skin[]>('/skins/store')
    if (
      data.some(
        (skin) =>
          (skin.previewHiddenTextures !== undefined &&
            !isSkinPreviewHiddenTextures(skin.previewHiddenTextures)) ||
          (skin.previewRotation !== undefined && !isSkinPreviewRotation(skin.previewRotation))
      )
    )
      throw new Error('Invalid skin preview rotation')
    if (data.some((skin) => !isSkinPreviewImageFields(skin as unknown as Record<string, unknown>)))
      throw new Error('Invalid skin preview image')
    rememberPreviewPaths(data)
    const apiUrl = currentApiOrigin()
    const skins = data.map((skin) => withSkinPreviewImageUrl(skin, apiUrl))
    return weaponKey ? skins.filter((skin) => skin.weaponKey === weaponKey) : skins
  },
  previewImageAccess() {
    const token = getWebSessionToken()
    if (!token) return Promise.resolve(false)
    if (previewImageAccess?.token !== token) {
      const allowed = authenticatedGet<{ allowed?: unknown }>(
        '/admin/skins/preview-images/access'
      ).then(
        (body) => body?.allowed === true,
        () => false
      )
      previewImageAccess = { token, allowed }
    }
    return previewImageAccess.allowed
  },
  async uploadPreviewImage(skinId: string, revision: string, png: ArrayBuffer) {
    if (!(await skins.previewImageAccess())) throw new Error('FORBIDDEN')
    const body = new FormData()
    body.set('revision', revision)
    body.set('file', new Blob([png], { type: 'image/png' }), 'card.png')
    await requestJson(`/admin/skins/${encodeURIComponent(skinId)}/preview-image`, {
      authenticated: true,
      init: { method: 'POST', body },
      timeoutMs: 30_000
    })
  },
  async mine(gameVersion: GameVersion = 'cs16'): Promise<OwnedSkin[]> {
    const items = await authenticatedGet<OwnedSkin[]>(
      `/skins/mine?gameVersion=${parseGameVersion(gameVersion)}`
    )
    if (
      items.some(
        ({ skin }) =>
          (skin.previewHiddenTextures !== undefined &&
            !isSkinPreviewHiddenTextures(skin.previewHiddenTextures)) ||
          (skin.previewRotation !== undefined && !isSkinPreviewRotation(skin.previewRotation))
      )
    )
      throw new Error('Invalid skin preview rotation')
    rememberPreviewPaths(items.map((item) => item.skin))
    return items
  },
  resaleQuote(skinId: string): Promise<SkinResaleQuote> {
    return authenticatedGet(`/skins/${encodeURIComponent(skinId)}/resale-quote`)
  },
  sell(skinId: string, quote: SkinResaleQuote): Promise<SkinResaleResult> {
    return jsonPost(`/skins/${encodeURIComponent(skinId)}/sell`, {
      currency: quote.currency,
      payout: quote.payout
    })
  },
  async setCharacter(team, model, gameVersion): Promise<void> {
    await jsonPost(`/skins/character?gameVersion=${parseGameVersion(gameVersion)}`, { team, model })
  },
  getLobbyLoadout(): Promise<LobbyLoadout> {
    return authenticatedGet('/skins/lobby-loadout')
  },
  async unlock(skinId: string, currency: SkinCurrency): Promise<UnlockResult> {
    const path =
      currency === 'P_CASH' ? `/skins/${skinId}/unlock-p-cash` : `/skins/${skinId}/unlock`
    const body = await jsonPost<Record<string, unknown>>(path)
    return { ...body, currency } as unknown as UnlockResult
  },
  async equip(skinId: string, gameVersion: GameVersion = 'cs16'): Promise<void> {
    await jsonPost(`/skins/${skinId}/equip?gameVersion=${parseGameVersion(gameVersion)}`)
  },
  async unequip(skinId: string, gameVersion: GameVersion = 'cs16'): Promise<void> {
    await jsonPost(`/skins/${skinId}/unequip?gameVersion=${parseGameVersion(gameVersion)}`)
  },
  async previewModel(skinId: string, kind: 'player' | 'view' = 'player'): Promise<ArrayBuffer> {
    const path =
      previewAccount === getWebSessionToken()
        ? previewPaths.get(kind === 'view' ? `${skinId}-view` : skinId)
        : undefined
    const local = path ? await readNativeModel(path) : null
    if (local) return local
    return requestArrayBuffer(`/skins/${skinId}/preview-model?kind=${kind}`, {
      authenticated: true
    })
  },
  async previewExplosionSprite(skinId: string): Promise<ArrayBuffer | null> {
    try {
      return await requestArrayBuffer(`/skins/${skinId}/preview-explosion-sprite`, {
        authenticated: true
      })
    } catch (error) {
      if (error instanceof Error && error.message === 'Request failed (404)') return null
      throw error
    }
  },
  async previewActionSound(skinId: string): Promise<ArrayBuffer | null> {
    try {
      const sound = await requestArrayBuffer(`/skins/${skinId}/preview-action-sound`, {
        authenticated: true
      })
      if (!isSkinPreviewAudio(sound)) throw new Error('Invalid preview audio')
      return sound
    } catch (error) {
      if (error instanceof Error && error.message === 'Request failed (404)') return null
      throw error
    }
  },
  async setLobbyWeapon(): Promise<void> {
    throw new Error('Lobby weapon selection is only available in the desktop app.')
  },
  async setLobbyWeaponKey(): Promise<void> {
    throw new Error('Lobby weapon selection is only available in the desktop app.')
  },
  async setLobbyPlayerModel(modelPath: string): Promise<void> {
    await jsonPost('/skins/lobby-player-model', { modelPath })
  },
  async pendingGift(): Promise<SkinGift | null> {
    const body = await authenticatedGet<{ gift: SkinGift | null }>('/skin-gifts/pending')
    return body.gift
  },
  async claimGift(
    giftId: string,
    rewardId: string
  ): Promise<{ reward: SkinGiftChoice; pointsGranted?: number; pCoinsGranted?: number }> {
    return jsonPost(`/skin-gifts/${giftId}/claim`, { rewardId })
  }
}

const parseNews = (value: unknown): NewsPost | null => {
  if (typeof value !== 'object' || value === null) return null
  const item = value as Record<string, unknown>
  if (
    typeof item.id !== 'string' ||
    typeof item.created_at !== 'string' ||
    typeof item.content !== 'string'
  ) {
    return null
  }
  const media = Array.isArray(item.media_attachments) ? item.media_attachments[0] : null
  const mediaUrl =
    typeof media === 'object' &&
    media !== null &&
    typeof (media as Record<string, unknown>).preview_url === 'string'
      ? String((media as Record<string, unknown>).preview_url)
      : null
  return {
    id: item.id,
    createdAt: item.created_at,
    url: typeof item.url === 'string' ? item.url : 'https://mastodon.social/@16competitive',
    content: item.content,
    mediaUrl
  }
}

const fetchNews = async (limit: 4 | 20, pinned = false): Promise<NewsPost[]> => {
  const query = new URLSearchParams({ limit: String(limit) })
  if (pinned) query.set('pinned', 'true')
  const response = await fetch(
    `https://mastodon.social/api/v1/accounts/117184181054588299/statuses?${query}`,
    { signal: AbortSignal.timeout(10_000) }
  )
  if (!response.ok) throw new Error('Could not load news.')
  const body: unknown = await response.json()
  return Array.isArray(body)
    ? body.map(parseNews).filter((post): post is NewsPost => post !== null)
    : []
}

async function webMenuFix(
  reset: boolean
): Promise<import('../shared/legacy-game').LegacyGameResult<null>> {
  try {
    await menuFix(reset)
    return { ok: true, value: null }
  } catch (error) {
    const required = error instanceof Error && error.message.includes('CS13_REQUIRED')
    return { ok: false, error: required ? 'installationRequired' : 'displayFixFailed' }
  }
}

const api: Window['api'] = {
  pCashBets: {
    get: async (id) => {
      validateBetMatchId(id)
      return parsePCashBetSnapshot(await authenticatedGet(`/matches/${id}/p-cash-bet`), id)
    },
    place: async (id, input) => {
      validateBetMatchId(id)
      validateBetInput(input)
      return parsePCashBetSnapshot(await jsonPost(`/matches/${id}/p-cash-bet`, input), id)
    }
  },
  auth: browserAuthApi,
  communityDirectory: {
    leave: async (expectedCommunityId) => {
      validateCommunityJoin(expectedCommunityId, null)
      return parseCommunityLeave(
        await jsonPost('/partners/communities/leave', { expectedCommunityId })
      )
    },
    list: loadBrowserCommunityDirectory,
    update: async (input) => {
      validateCommunityUpdate(input)
      await requestJson('/partners/branding/settings', {
        authenticated: true,
        init: {
          method: 'PUT',
          body: JSON.stringify(communityUpdateBody(input))
        }
      })
      return { saved: true }
    },
    ownerSettings: async () =>
      parseCommunityOwnerSettings(await authenticatedGet('/partners/branding/settings')),
    uploadServerImage: async (id, bytes) => {
      validateServerImageUpload(id, bytes)
      const body = new FormData()
      body.set('file', new Blob([new Uint8Array(bytes)]), 'server-image')
      return parseServerImageUpload(
        await requestJson(`/partners/branding/servers/${id}/image`, {
          authenticated: true,
          init: { method: 'POST', body },
          timeoutMs: 30_000
        })
      )
    },
    join: async (id, expectedCommunityId) => {
      validateCommunityJoin(id, expectedCommunityId)
      const result = parseCommunityJoin(
        await jsonPost(`/partners/communities/${id}/join`, { expectedCommunityId })
      )
      if (result.communityId !== id) throw new Error('INVALID_COMMUNITY_JOIN')
      return result
    }
  },
  communityMembership: {
    async pending() {
      return parseCommunityTransfer(await authenticatedGet('/partners/community/transfer'))
    },
    async decide(id, accept) {
      validateCommunityDecision(id, accept)
      return parseCommunityDecision(
        await jsonPost('/partners/community/transfer', { requestId: id, accept })
      )
    },
    async linkServer(code) {
      validateServerLinkCode(code)
      return parseServerLink(await jsonPost('/partners/plugin/link', { code }))
    }
  },
  communityChat: {
    members: async (page, communityId) =>
      parseCommunityMembers(await authenticatedGet(communityMembersPath(page, communityId))),
    kickMember: async (communityId, playerId) => {
      validateCommunityJoin(communityId, null)
      validateCommunityJoin(playerId, null)
      const result = await requestJson<{ removed?: unknown }>(
        `/admin/communities/${communityId}/members/${playerId}`,
        { authenticated: true, init: { method: 'DELETE' } }
      )
      if (result?.removed !== true) throw new Error('COMMUNITY_KICK_FAILED')
      return { removed: true as const }
    },
    history: async () => parseCommunityHistory(await authenticatedGet('/partners/community/chat')),
    send: async (communityId, message) =>
      parseCommunityMessage(await jsonPost('/partners/community/chat', { communityId, message }))
  },
  partnerServers: {
    async list(communityId) {
      if (communityId !== undefined) validateCommunityJoin(communityId, null)
      return parsePartnerServerStatuses(
        await authenticatedGet(
          `/partners/community/servers${communityId ? `?communityId=${communityId}` : ''}`
        )
      )
    },
    async connect(id, groupId, communityId) {
      const group = groupId
        ? parsePartnerLaunchGroup(await authenticatedGet(`/partners/launch/${groupId}`))
        : null
      const servers = group ? [] : await this.list(communityId)
      const server =
        group?.server.id === id
          ? group.server
          : servers.find((row) => row.id === id && row.online !== false)
      if (!server) throw new Error('INVALID_SERVER')
      if (server.gameVersion === 'cs13') {
        await launchPartnerWithNativeHelper(id, groupId, communityId)
        return
      }
      const ticket = parsePartnerLaunchTicket(
        await jsonPost(`/partners/servers/${id}/launch-ticket`, {})
      )
      const args = partnerLaunchArguments(server.host, server.port, ticket).join(' ')
      if (group) await jsonPost(`/partners/launch/${group.id}/launched`, {})
      window.location.href = `steam://run/10//${encodeURIComponent(args)}/`
    },
    async startGroup(serverId) {
      return parsePartnerLaunchGroup(
        await jsonPost(`/partners/servers/${serverId}/party-launch`, {})
      )
    },
    async pendingGroup() {
      const response = await authenticatedGet('/partners/launch/pending')
      return response === null ? null : parsePartnerLaunchGroup(response)
    },
    async getGroup(groupId) {
      return parsePartnerLaunchGroup(await authenticatedGet(`/partners/launch/${groupId}`))
    },
    async respondGroup(groupId, accepted) {
      return parsePartnerLaunchGroup(
        await jsonPost(`/partners/launch/${groupId}/response`, { accepted })
      )
    },
    async markLaunched(groupId) {
      await jsonPost(`/partners/launch/${groupId}/launched`, {})
    },
    async presence() {
      const response = await authenticatedGet('/partners/play/presence')
      return response === null ? null : parsePartnerPresence(response)
    }
  },
  partnerBranding: {
    async setCs13InstallerOffer(enabled) {
      await requestJson('/partners/branding/settings', {
        authenticated: true,
        init: { method: 'PUT', body: JSON.stringify({ offerCs13Installer: enabled }) }
      })
    },
    async getJoined() {
      const token = getWebSessionToken()
      if (!token) return { branding: null }
      const result = await authenticatedGet('/partners/branding/me')
      if (getWebSessionToken() !== token) throw new Error('Session changed.')
      return parsePartnerBranding(result, currentApiOrigin())
    },
    async get() {
      const token = getWebSessionToken()
      const partnerId = getBrowserPartnerId()
      if (!token && !partnerId) return { branding: null }
      // A partner PWA link chooses the presentation context, independently of
      // account affiliation. Only the backend can approve membership changes.
      const response: unknown = partnerId
        ? await requestJson(`/partners/branding/public/${partnerId}`)
        : await authenticatedGet('/partners/branding/me')
      if (getWebSessionToken() !== token) throw new Error('Session changed.')
      return parsePartnerBranding(response, currentApiOrigin())
    }
  },
  customGames,

  antiCheat: {
    async getDeviceStatus() {
      // The browser has no privileged hardware fingerprint. Account/server bans
      // remain enforced by authenticated backend endpoints and matchmaking.
      return nativeDeviceStatus()
    }
  },

  cases: {
    preview: async (id) =>
      parseCasePreview(
        await authenticatedGet('/cases/' + caseId(id) + '/preview'),
        id,
        currentApiOrigin()
      ),
    shop: async () => parseCaseShop(await authenticatedGet('/cases/shop'), currentApiOrigin()),
    buy: async (id, input) =>
      parseCaseBalance(await jsonPost('/cases/' + caseId(id) + '/buy', parseCasePurchase(input))),
    inventory: async () =>
      parseCases(await authenticatedGet('/cases/inventory'), currentApiOrigin()),
    open: async (id: string) =>
      parseCaseReward(
        await requestJson('/cases/' + caseId(id) + '/open', {
          authenticated: true,
          init: { method: 'POST' }
        })
      )
  },
  rewards: {
    pending: async () => parseRewardInbox(await authenticatedGet('/rewards/pending')),
    consume: async (ids: string[]): Promise<void> => {
      if (!validRewardIds(ids)) throw new Error('Invalid reward receipts')
      const body = await requestJson<{ ok: boolean }>('/rewards/consume', {
        authenticated: true,
        init: {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ids })
        }
      })
      if (body.ok !== true) throw new Error('Reward acknowledgment failed')
    }
  },
  dailyQuests: {
    get(): Promise<DailyQuestSnapshot> {
      return authenticatedGet('/daily-quests?capsuleRewards=1')
    }
  },

  friends,

  legacyGame: {
    async openDownload() {
      return { ok: false, error: 'unsupportedPlatform' }
    },
    async get() {
      return { ok: false, error: 'unsupportedPlatform' }
    },
    async choose() {
      return { ok: false, error: 'unsupportedPlatform' }
    },
    async launch() {
      return { ok: false, error: 'unsupportedPlatform' }
    },
    // The web helper runs the Windows menu fix; these reach it only when it is installed.
    editDisplayFix: () => webMenuFix(false),
    resetDisplayFix: () => webMenuFix(true)
  },

  gameSettings: {
    async nativeSessionStatus(id) {
      const { nativeVoiceStatus } = await import('./local-play')
      return nativeVoiceStatus(id)
    },
    async setNativeVoice(preferences) {
      await saveHelperPreferences({ voice: parseNativeVoicePreferences(preferences) })
    },
    async setDisplay(display) {
      return saveHelperPreferences({ display })
    },
    async get() {
      let local: NativeHelperSettings | null = null
      let settings: GameSettings
      try {
        local = isMacWebPlay() ? null : await nativeHelperSettings({ action: 'get' })
        settings = local ? helperGameSettings(local) : browserSettings()
      } catch {
        // A stopped/blocked helper must not erase the folder just selected in
        // this account's session. Readiness still gates competitive actions.
        settings = {
          ...(lastHelperSettings?.accountToken === getWebSessionToken()
            ? lastHelperSettings.settings
            : browserSettings())
        }
      }
      try {
        const profile = await requestJson<{ profile: string | null }>('/auth/crosshair', {
          authenticated: true
        })
        settings.crosshair = profile.profile
          ? parseNativeCrosshairConfig(profile.profile)
          : DEFAULT_CROSSHAIR
        if (local && profile.profile && local.crosshairConfig?.trim() !== profile.profile.trim()) {
          try {
            const synced = await saveHelperPreferences({ crosshairConfig: `${profile.profile}\n` })
            return { ...synced, crosshair: settings.crosshair }
          } catch {
            // Account profile remains usable even if the helper has stopped.
          }
        }
      } catch {
        // Keep the helper's local profile when the account API is unavailable.
      }
      return settings
    },
    async chooseFolder() {
      return (await webHelperSettings({ action: 'choose', game: 'cs16' })).cs16FolderPath
    },
    async installNextClient() {
      const folderPath = await nativeNextClient(true)
      if (folderPath)
        return helperGameSettings(
          await webHelperSettings({ action: 'select', game: 'cs16', folderPath })
        )
      return undefined
    },
    async cancelNextClientInstall() {
      await cancelNativeInstaller()
    },
    async detectNextClient() {
      return nativeNextClient(false)
    },
    onNextClientInstallProgress: onNativeInstallerProgress,
    async save(folderPath) {
      return helperGameSettings(
        await webHelperSettings({ action: 'select', game: 'cs16', folderPath })
      )
    },
    async setVoicePttKey(key) {
      const [team, partyKey] = getPttKeys()
      const next: [string, string] = key.startsWith('party:')
        ? [team, key.slice('party:'.length)]
        : [key, partyKey]
      if (next[0].toLowerCase() === next[1].toLowerCase()) {
        throw new Error('Team and Party talk need different push-to-talk keys.')
      }
      if (isMacWebPlay()) {
        localStorage.setItem(PTT_KEYS_KEY, JSON.stringify(parseVoicePttKeys(next)))
        return browserSettings()
      }
      const settings = await saveHelperPreferences({ voicePttKeys: next })
      localStorage.setItem(PTT_KEYS_KEY, JSON.stringify(next))
      return settings
    },
    getCvars: () => browserGoldsrcCvars(),
    saveCvars: (cvars) => browserGoldsrcCvars(cvars),
    async setCrosshair(profile) {
      return saveBrowserCrosshair(
        profile,
        (config) =>
          requestJson('/auth/crosshair', {
            authenticated: true,
            init: { method: 'PUT', body: JSON.stringify({ profile: config }) }
          }),
        (config) =>
          isMacWebPlay()
            ? Promise.resolve(browserSettings())
            : saveHelperPreferences({ crosshairConfig: config }),
        browserSettings
      )
    },
    async setNextClientIntegration(enabled) {
      return saveHelperPreferences({ enhancementsEnabled: enabled })
    },
    async completeSetup() {
      throw new Error('Game setup requires the desktop launcher.')
    },
    async setPlayerPingKey(key) {
      return saveHelperPreferences({ playerPingKey: key })
    },
    async setFastSwitch(enabled) {
      return saveHelperPreferences({ fastSwitchEnabled: enabled })
    },
    async setCustomScoreboard(enabled) {
      if (isMacWebPlay()) {
        saveCustomScoreboard(enabled)
        return browserSettings()
      }
      return saveHelperPreferences({ customScoreboardEnabled: enabled })
    },
    async setLightweightHud(enabled) {
      return saveHelperPreferences({ lightweightHud: enabled })
    },
    async setKillCards(enabled) {
      return saveHelperPreferences({ killCardsEnabled: enabled })
    },
    async getAssetSyncStatus(): Promise<SkinAssetSyncProgress> {
      return nativeAssetStatus()
    },
    canSyncAssets: () => preferredLocalLauncher() === 'rust',
    async syncAssets(mode, game) {
      await syncNativeAssets(mode, game)
    },
    onAssetSyncProgress: onNativeAssetSync
  },

  leaderboard: {
    async getMatchStanding(id) {
      const data = await requestJson<unknown>(
        `/leaderboard/featured-ladder/matches/${encodeURIComponent(id)}`,
        { authenticated: true }
      )
      return parseMatchStanding(data)
    },
    async getTopMmr(continentOf?: string): Promise<TopMmrLeaderboard> {
      const query = continentOf ? `?continentOf=${encodeURIComponent(continentOf)}` : ''
      const leaderboard = await requestJson<Omit<TopMmrLeaderboard, 'currentPlayer'>>(
        `/leaderboard/top-mmr${query}`
      )
      let currentPlayer: LeaderboardEntry | null = null
      if (getWebSessionToken()) {
        try {
          currentPlayer = await requestJson<LeaderboardEntry>(`/leaderboard/me${query}`, {
            authenticated: true
          })
        } catch {
          currentPlayer = null
        }
      }
      return { ...leaderboard, currentPlayer }
    },
    getFeaturedLadder(): Promise<FeaturedRankedLadder> {
      return requestJson('/leaderboard/featured-ladder')
    },
    async getMmrHistoryAccess() {
      if (!readCachedSession()) return false
      return parseMmrHistoryAccess(
        await authenticatedGet<unknown>('/leaderboard/mmr-history/access')
      )
    },
    async getMmrHistory(range, playerIds) {
      if (!isMmrHistoryRange(range) || !isMmrHistoryPlayerIds(playerIds)) {
        throw new Error('Invalid MMR history request')
      }
      return parseMmrHistory(await authenticatedGet<unknown>(mmrHistoryPath(range, playerIds)))
    },
    async downloadMmrHistory(range) {
      if (!isMmrHistoryRange(range)) throw new Error('Invalid MMR history request')
      const response = await fetch(new URL(mmrHistoryExportPath(range), currentApiOrigin()), {
        headers: authenticatedHeaders(),
        credentials: 'omit',
        signal: AbortSignal.timeout(60_000)
      })
      if (!response.ok) throw new Error(`MMR history download failed (${response.status})`)
      return mmrHistoryFile(range, new Uint8Array(await response.arrayBuffer()))
    }
  },

  matchmaking: { ...browserMatchmakingApi, nativeHelperSettings: webHelperSettings },

  liveWatch: {
    games: async () => parseLiveGames(await requestJson<unknown>('/live-watch')),
    recent: async (before) => {
      const list = await recentPage(before)
      void savedGames.seen(savedFor(), list.games).catch(notKept)
      return list
    },
    async part(game, kind, from) {
      const parsed = parseLiveGame(game)
      if (!parsed) throw new Error('LIVE_WATCH_UNAVAILABLE')
      const url = liveFeedPartUrl(parsed, kind, from, currentApiOrigin(), (origin) =>
        Boolean(allowedHelperApiOrigin(origin))
      )
      return readLiveFeedPart(
        await fetch(url, {
          headers: authenticatedHeaders(),
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.timeout(30_000)
        }),
        MAX_LIVE_PART_BYTES
      )
    },
    async status(game) {
      const response = await liveCardRequest(game, 'status')
      return response.ok ? parseLiveGameStatus(await response.json()) : null
    },
    async shot(game) {
      const response = await liveCardRequest(game, 'shot')
      if (!response.ok) return null
      const bytes = await response.arrayBuffer()
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_LIVE_SHOT_BYTES) return null
      void savedGames.seenPicture(savedFor(), game.id, bytes).catch(notKept)
      return bytes
    },
    // Without an account, only the few frames the replay's pass allows are sent.
    async sendShot(game, picture) {
      if (picture.byteLength === 0 || picture.byteLength > MAX_LIVE_SHOT_BYTES) return
      let pass: string | null = null
      if (!getWebSessionToken()) {
        const replay = replayNodes.get(game.id)
        if (!replay?.pass || replay.framesLeft <= 0) return
        replay.framesLeft -= 1
        pass = replay.pass
      }
      await liveCardRequest(
        game,
        'shot',
        { method: 'POST', headers: { 'content-type': 'image/webp' }, body: picture },
        pass
      )
    }
  },
  replayViewer: {
    async viewModels() {
      const { viewModels } = await requestJson<{ viewModels: unknown }>('/live-watch/view-models')
      const models: Record<string, string> = {}
      if (viewModels && typeof viewModels === 'object')
        for (const [held, view] of Object.entries(viewModels))
          if (typeof view === 'string' && held.length <= 256 && view.length <= 256)
            models[held] = view
      return models
    },
    cardAddress(matchId: string) {
      const replay = replayNodes.get(matchId)
      return replay ? `${replay.origin}/live-watch/${matchId}` : null
    },
    async demo(matchId: string): Promise<ReplayDemo> {
      // A replay watched before opens from this browser, also after the service deleted its copy.
      const accountId = readCachedSession()?.player.id ?? null
      const saved = await readSavedWebReplay(accountId, matchId)
      if (saved) return saved
      let pass: string | null = null
      const { file, url } = await fetchDemoOnWeb(matchId, {
        // A finished queue match is public; any other replay needs the account.
        info: (id) =>
          requestJson(`/profile/matches/${id}/demo`, {
            authenticated: Boolean(getWebSessionToken())
          }),
        download: async (url) => {
          const response = await fetch(url, {
            headers: authenticatedHeaders(),
            credentials: 'omit',
            redirect: 'error',
            signal: AbortSignal.timeout(180_000)
          })
          pass = response.headers.get('x-replay-shot-pass')
          return response
        },
        apiOrigin: currentApiOrigin,
        trustedOrigin: (origin) => Boolean(allowedHelperApiOrigin(origin))
      })
      replayNodes.set(matchId, { origin: url.origin, pass, framesLeft: PASS_FRAMES })
      const bytes = new Uint8Array(await file.arrayBuffer())
      const protocol = demoNetProtocol(bytes)
      if (protocol === null) throw new Error('MATCH_DEMO_UNAVAILABLE')
      if (!VIEWER_DEMO_PROTOCOLS.includes(protocol))
        throw new Error('MATCH_DEMO_VIEWER_UNSUPPORTED')
      // Money and armor for the HUD; the replay plays without them.
      const hudUrl = replayHudUrl(url)
      const hud = hudUrl
        ? await fetch(hudUrl, {
            headers: authenticatedHeaders(),
            credentials: 'omit',
            redirect: 'error',
            signal: AbortSignal.timeout(30_000)
          })
            .then(readReplayHud)
            .catch(() => null)
        : null
      const replay = { demo: bytes.buffer, hud }
      await saveWebReplay(accountId, matchId, replay)
        .then(() => savedGames.saved(accountId, matchId))
        .catch((error) =>
          console.warn('[ReplayViewer] Could not save the replay in this browser', error)
        )
      return replay
    },
    savedMatches: () => savedWebReplayIds(savedFor()),
    savedGames: () => savedGames.games(savedFor()),
    savedPicture: (matchId) => savedGames.picture(savedFor(), matchId),
    storage: webReplayStorageStatus,
    setStorage: (preference) =>
      setWebReplayStorage(readCachedSession()?.player.id ?? null, preference),
    // A browser tab cannot ask to stay at full speed.
    exporting: async () => undefined,
    // The web helper reads the CS 1.6 folder only, so a CS 1.3 recording takes
    // every file from the service: never a CS 1.6 model in its place.
    localGameFile: (path, game = 'cs16') =>
      game === 'cs16' ? readNativeReplayFile(path) : Promise.resolve(null),
    async serverGameFile(path: string, game: ReplayGame = 'cs16'): Promise<ArrayBuffer | null> {
      const key = replayFileKey(path)
      if (!key) return null
      const response = await fetch(new URL(replayServerFilePath(key, game), currentApiOrigin()), {
        headers: authenticatedHeaders(),
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.timeout(60_000)
      }).catch(() => null)
      if (!response?.ok) return null
      if (Number(response.headers.get('content-length')) > MAX_REPLAY_FILE_BYTES) return null
      const buffer = await response.arrayBuffer()
      return buffer.byteLength <= MAX_REPLAY_FILE_BYTES ? buffer : null
    },
    async canOpenInGame(): Promise<boolean> {
      return preferredLocalLauncher() === 'rust'
    }
  },

  matchHistory: {
    async get(): Promise<MatchHistoryEntry[]> {
      const body = await authenticatedGet<{ matches: MatchHistoryEntry[] }>('/profile/matches')
      return body.matches
    },
    async getSummary(matchId: string): Promise<MatchSummary> {
      const body = await authenticatedGet<{ match: MatchSummary }>(`/profile/matches/${matchId}`)
      return body.match
    },
    async getPlayerProfile(playerId: string): Promise<PlayerProfile> {
      const body = await authenticatedGet<{ player: PlayerProfile }>(`/profile/players/${playerId}`)
      if (!isPlayerProfile(body.player)) throw new Error('Invalid player profile')
      return body.player
    },
    async watchDemo(matchId: string): Promise<void> {
      await watchDemoOnWeb(matchId, {
        openInGame: watchDemoWithNativeHelper,
        info: (id) => authenticatedGet(`/profile/matches/${id}/demo`),
        download: (url) =>
          fetch(url, {
            headers: authenticatedHeaders(),
            credentials: 'omit',
            redirect: 'error',
            signal: AbortSignal.timeout(180_000)
          }),
        save: (file, name) => {
          const link = document.createElement('a')
          link.href = URL.createObjectURL(file)
          link.download = name
          link.click()
          setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
        },
        apiOrigin: currentApiOrigin,
        trustedOrigin: (origin) => Boolean(allowedHelperApiOrigin(origin))
      })
    },
    async getSurvey(matchId: string): Promise<MatchSurveyStatus> {
      return authenticatedGet<MatchSurveyStatus>(`/profile/matches/${matchId}/survey`)
    },
    async getPendingSurvey(): Promise<PendingMatchSurvey | null> {
      const body = await authenticatedGet<{ match: PendingMatchSurvey | null }>(
        '/profile/matches/pending-survey'
      )
      return body.match
    },
    async submitSurvey(
      matchId: string,
      funRating: number,
      fairnessRating: number,
      comment?: string
    ): Promise<MatchSurveySubmission> {
      return jsonPost<MatchSurveySubmission>(`/profile/matches/${matchId}/survey`, {
        funRating,
        fairnessRating,
        comment: comment?.trim()
      })
    }
  },

  news: {
    async getPreview() {
      const [pinned, recent] = await Promise.all([fetchNews(4, true), fetchNews(4)])
      const pinnedIds = new Set(pinned.map(({ id }) => id))
      return [...pinned, ...recent.filter(({ id }) => !pinnedIds.has(id))].slice(0, 2)
    },
    getAll() {
      return fetchNews(20)
    },
    async getVisibility() {
      return parseNewsVisibility(await requestJson('/news/visibility'))
    }
  },

  operations: {
    async getActive(): Promise<Operation | null> {
      const body = await requestJson<{ operation: Operation | null }>('/operations/active')
      return validateOperationStickerRewards(body.operation)
    },
    async getMine(): Promise<OperationSnapshot> {
      const snapshot = await authenticatedGet<OperationSnapshot>('/operations/me')
      validateOperationStickerRewards(snapshot.operation)
      return snapshot
    },
    async markViewed(operationId: string, viewedPoints: number): Promise<OperationViewedResult> {
      return jsonPost(`/operations/${operationId}/view`, { viewedPoints })
    }
  },

  redeemCodes: {
    async redeem(code: string): Promise<RedeemCodeResponse> {
      try {
        const result = await jsonPost<{
          code: string
          pointsGranted: number
          points: number
          pCashGranted?: number
          pCash?: number | null
          skinId: string | null
          skinGranted: boolean
        }>('/redeem-codes/redeem', { code: code.trim() })
        if (!validRedeemRewardDetails(result)) throw new Error('Invalid redemption response')
        return { ok: true, result }
      } catch (error) {
        const codeValue = (error as Error & { code?: string }).code
        const known = [
          'UNAUTHORIZED',
          'INVALID_CODE',
          'CODE_NOT_FOUND',
          'CODE_EXPIRED',
          'CODE_LIMIT_REACHED',
          'CODE_ALREADY_REDEEMED',
          'INTERNAL_ERROR'
        ] as const
        const errorCode = known.includes(codeValue as (typeof known)[number])
          ? (codeValue as (typeof known)[number])
          : 'INTERNAL_ERROR'
        return {
          ok: false,
          error: errorCode,
          message: error instanceof Error ? error.message : 'Could not redeem the code.'
        }
      }
    }
  },

  skins,

  models: {
    async read(relativePath: string): Promise<ArrayBuffer> {
      const normalized = relativePath.replace(/\\/g, '/').replace(/^models\//i, '')
      if (normalized.startsWith('lobby/')) {
        const file = normalized.slice('lobby/'.length)
        if (!/^[a-z0-9_]+\.mdl$/i.test(file)) throw new Error('Invalid lobby model.')
        return requestArrayBuffer(partnerAssetPath(`lobby-models/${encodeURIComponent(file)}`), {
          baseUrl: window.location.origin
        })
      }
      const native = await readNativeModel(normalized)
      if (native) return native

      const stockPlayer = normalized.match(
        /^player\/(arctic|gign|gsg9|guerilla|leet|sas|terror|urban)\/\1\.mdl$/i
      )
      if (stockPlayer) {
        return requestArrayBuffer(
          partnerAssetPath(
            `lobby-models/${encodeURIComponent(stockPlayer[1].toLowerCase() + '_lobby.mdl')}`
          ),
          { baseUrl: window.location.origin }
        )
      }

      const stockModel = readWebStockModel(normalized)
      if (stockModel) return stockModel

      const bundled = bundledModels[normalized.toLowerCase()]
      if (bundled) {
        const response = await fetch(bundled)
        if (!response.ok) throw new Error('Bundled weapon model is unavailable.')
        return response.arrayBuffer()
      }
      if (/^p_[a-z0-9_]+\.mdl$/i.test(normalized)) {
        throw new Error('This stock weapon model is unavailable in the browser.')
      }

      const key = relativePath.replace(/\\/g, '/').startsWith('models/')
        ? relativePath.replace(/\\/g, '/')
        : `models/${normalized}`
      return requestArrayBuffer(`/skins/assets/file?path=${encodeURIComponent(key)}`, {
        authenticated: true
      })
    },
    async readThumbnail(cacheKey: string) {
      const cached = thumbnailCache.get(cacheKey)
      return cached ? cached.slice(0) : null
    },
    async writeThumbnail(cacheKey: string, png: ArrayBuffer) {
      thumbnailCache.set(cacheKey, png.slice(0))
    }
  },

  party,

  updater: {
    async getCurrentVersion() {
      return __SIXTEEN_COMPETITIVE_VERSION__
    },
    async getStatus() {
      return { state: 'idle' }
    },
    async getNewerVersion() {
      // A deploy replaces the entry script's hashed name; a refresh then loads the new build.
      const entry = /assets\/index-[A-Za-z0-9_-]+\.js/
      const running = Array.from(document.scripts)
        .map((script) => entry.exec(script.src)?.[0])
        .find(Boolean)
      if (!running) return null
      try {
        const response = await fetch(new URL('index.html', document.baseURI), {
          cache: 'no-store',
          signal: AbortSignal.timeout(10_000)
        })
        if (!response.ok) return null
        const served = entry.exec(await response.text())?.[0]
        return served && served !== running ? 'web' : null
      } catch {
        return null
      }
    },
    async checkAfterGameAtLobby() {
      return
    },
    async restartAndInstall() {
      window.location.reload()
    },
    async retry() {
      window.location.reload()
    },
    async openDownload() {
      const partnerId = getBrowserPartnerId()
      if (partnerId) {
        const response = await requestJson<{ branding: { desktopAppEnabled?: boolean } | null }>(
          `/partners/branding/public/${partnerId}`
        )
        if (response.branding?.desktopAppEnabled === false) return
        const platform = /Linux/i.test(navigator.userAgent) ? 'linux' : 'windows'
        window.open(
          new URL(
            `/partners/download/${platform}?partnerId=${partnerId}`,
            currentApiOrigin()
          ).toString(),
          '_blank',
          'noopener,noreferrer'
        )
        return
      }
      window.open(
        'https://github.com/keenplify/16competitive-client/releases/latest',
        '_blank',
        'noopener,noreferrer'
      )
    },
    async rendererReady() {
      return
    },
    onStatus() {
      return () => undefined
    }
  },

  window: {
    async maximize() {
      // Browser window management belongs to the user/browser.
    },
    async focus() {
      window.focus()
    },
    async openCounterStrikeSteamStore() {
      window.location.href = 'steam://store/10'
    },
    async exit() {
      window.location.href = 'https://www.papamo.dev/16competitive'
    }
  },

  diagnosticLogs: createWebDiagnosticReports({
    session: getWebSessionToken,
    post: (body, signedIn) =>
      signedIn
        ? jsonPost('/auth/issue-reports', body)
        : requestJson('/auth/issue-reports', {
            init: { method: 'POST', body: JSON.stringify(body) }
          }),
    logs: nativeDiagnosticLogs,
    prepare: nativeCompatibilityPreview,
    upload: nativeCompatibilityUpload
  })
}

window.api = api
import {
  parseCollections,
  parseCollectionDetail,
  parseCollectionQuote,
  parseCollectionPurchase,
  validateCollectionId,
  validateCollectionCurrency,
  validateCollectionBuy
} from '../shared/skin-collections'
