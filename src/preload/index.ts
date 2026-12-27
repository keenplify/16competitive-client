import { LIVE_WATCH_CHANNELS, type LiveWatchApi } from '../shared/live-watch'
import { CASE_CHANNELS, type CasesApi } from '../shared/cases'
import { REWARD_CHANNELS, type RewardInboxApi } from '../shared/reward-inbox'
import { PCASH_BET_CHANNELS, type PCashBetsApi } from '../shared/pcash-bets'
import { STICKER_CHANNELS } from '../shared/stickers'
import {
  COMMUNITY_DIRECTORY_CHANNELS,
  type CommunityDirectoryApi
} from '../shared/community-directory'
import {
  COMMUNITY_MEMBERSHIP_CHANNELS,
  type CommunityMembershipApi
} from '../shared/community-membership'
import {
  PARTNER_SERVER_CHANNELS,
  COMMUNITY_CHAT_CHANNELS,
  type PartnerServersApi,
  type CommunityChatApi
} from '../shared/partner-community'
import {
  PARTNER_BRANDING_CHANNEL,
  JOINED_BRANDING_CHANNEL,
  type PartnerBrandingApi
} from '../shared/partner-branding'
import { ADMIN_DEMO_CHANNELS, type AdminDemosApi } from '../shared/admin-demos'
import { contextBridge, ipcRenderer } from 'electron'
import type { AuthApi } from '../shared/auth'
import { AUTH_CHANNELS } from '../shared/auth'
import type { AntiCheatApi } from '../shared/anti-cheat'
import { ANTICHEAT_CHANNELS } from '../shared/anti-cheat'
import type { DailyQuestsApi } from '../shared/daily-quests'
import { DAILY_QUEST_CHANNELS } from '../shared/daily-quests'
import type { MatchmakingApi, MatchmakingEvent } from '../shared/matchmaking'
import { MATCHMAKING_CHANNELS } from '../shared/matchmaking'
import type { WindowApi } from '../shared/window'
import { WINDOW_CHANNELS } from '../shared/window'
import type { ModelApi } from '../shared/models'
import { MODEL_CHANNELS } from '../shared/models'
import type { PartyApi } from '../shared/party'
import { PARTY_CHANNELS } from '../shared/party'
import type { FriendsApi } from '../shared/friends'
import { FRIEND_CHANNELS } from '../shared/friends'
import type {
  GameSettingsApi,
  NextClientInstallProgress,
  SkinAssetSyncProgress
} from '../shared/game-settings'
import { GAME_SETTINGS_CHANNELS } from '../shared/game-settings'
import { LEGACY_GAME_CHANNELS, type LegacyGameApi } from '../shared/legacy-game'
import type { MatchHistoryApi } from '../shared/match-history'
import { MATCH_HISTORY_CHANNELS } from '../shared/match-history'
import { REPLAY_VIEWER_CHANNELS, type ReplayViewerApi } from '../shared/replay-viewer'
import type { SkinsApi } from '../shared/skins'
import { SKIN_CHANNELS } from '../shared/skins'
import type { UpdaterApi } from '../shared/updater'
import { UPDATE_CHANNELS } from '../shared/updater'
import type { LeaderboardApi } from '../shared/leaderboard'
import { LEADERBOARD_CHANNELS } from '../shared/leaderboard'
import type { NewsApi } from '../shared/news'
import { NEWS_CHANNELS } from '../shared/news'
import type { RedeemCodesApi } from '../shared/redeem-codes'
import { REDEEM_CODE_CHANNELS } from '../shared/redeem-codes'
import type { DiagnosticLogsApi } from '../shared/diagnostic-logs'
import type { OperationsApi } from '../shared/operations'
import { OPERATION_CHANNELS } from '../shared/operations'
import { DIAGNOSTIC_LOG_CHANNELS } from '../shared/diagnostic-logs'
import type { CustomGamesApi } from '../shared/custom-games'
import { CUSTOM_GAME_CHANNELS } from '../shared/custom-games'

const communityDirectory: CommunityDirectoryApi = {
  leave: (expected) => ipcRenderer.invoke(COMMUNITY_DIRECTORY_CHANNELS.leave, expected),
  list: (query) => ipcRenderer.invoke(COMMUNITY_DIRECTORY_CHANNELS.list, query),
  join: (id, expected) => ipcRenderer.invoke(COMMUNITY_DIRECTORY_CHANNELS.join, id, expected),
  update: (input) => ipcRenderer.invoke(COMMUNITY_DIRECTORY_CHANNELS.update, input),
  ownerSettings: () => ipcRenderer.invoke(COMMUNITY_DIRECTORY_CHANNELS.ownerSettings),
  uploadServerImage: (id, bytes) =>
    ipcRenderer.invoke(COMMUNITY_DIRECTORY_CHANNELS.uploadServerImage, id, bytes)
}
const communityMembership: CommunityMembershipApi = {
  pending: () => ipcRenderer.invoke(COMMUNITY_MEMBERSHIP_CHANNELS.pending),
  decide: (id, accept) => ipcRenderer.invoke(COMMUNITY_MEMBERSHIP_CHANNELS.decide, id, accept),
  linkServer: (code) => ipcRenderer.invoke(COMMUNITY_MEMBERSHIP_CHANNELS.link, code)
}
const partnerBranding: PartnerBrandingApi = {
  get: () => ipcRenderer.invoke(PARTNER_BRANDING_CHANNEL),
  getJoined: () => ipcRenderer.invoke(JOINED_BRANDING_CHANNEL)
}

const auth: AuthApi = {
  getIcafeBranchInfo: () => ipcRenderer.invoke(AUTH_CHANNELS.icafeBranchInfo),
  linkIcafeBranch: (code) => ipcRenderer.invoke(AUTH_CHANNELS.icafeBranchLink, code),
  unlinkIcafeBranch: () => ipcRenderer.invoke(AUTH_CHANNELS.icafeBranchUnlink),
  login: (credentials) => ipcRenderer.invoke(AUTH_CHANNELS.login, credentials),
  register: (credentials) => ipcRenderer.invoke(AUTH_CHANNELS.register, credentials),
  requestPasswordReset: (identifier) =>
    ipcRenderer.invoke(AUTH_CHANNELS.passwordResetRequest, identifier),
  completePasswordReset: (identifier, code, newPassword) =>
    ipcRenderer.invoke(AUTH_CHANNELS.passwordResetComplete, identifier, code, newPassword),
  social: (provider) => ipcRenderer.invoke(AUTH_CHANNELS.social, provider),
  reopenSocial: (provider) => ipcRenderer.invoke(AUTH_CHANNELS.socialReopen, provider),
  completeSocial: (provider, pollToken, email) =>
    ipcRenderer.invoke(AUTH_CHANNELS.socialComplete, provider, pollToken, email),
  completeSocialPassword: (pollToken, password) =>
    ipcRenderer.invoke(AUTH_CHANNELS.socialPasswordComplete, pollToken, password),
  getSocialConnections: () => ipcRenderer.invoke(AUTH_CHANNELS.socialConnections),
  getDiscordNotifications: () => ipcRenderer.invoke(AUTH_CHANNELS.discordNotificationsGet),
  setDiscordNotifications: (enabled) =>
    ipcRenderer.invoke(AUTH_CHANNELS.discordNotificationsSet, enabled),
  testDiscordNotifications: () => ipcRenderer.invoke(AUTH_CHANNELS.discordNotificationsTest),
  connectSocial: (provider) => ipcRenderer.invoke(AUTH_CHANNELS.socialConnect, provider),
  emailPreference: (action) => ipcRenderer.invoke(AUTH_CHANNELS.emailPreference, action),
  checkUsername: (username) => ipcRenderer.invoke(AUTH_CHANNELS.usernameCheck, username),
  changeUsername: (username) => ipcRenderer.invoke(AUTH_CHANNELS.usernameChange, username),
  getReferralStatus: () => ipcRenderer.invoke(AUTH_CHANNELS.referralStatus),
  claimReferralCode: (code) => ipcRenderer.invoke(AUTH_CHANNELS.referralClaim, code),
  changePassword: (credentials) => ipcRenderer.invoke(AUTH_CHANNELS.passwordChange, credentials),
  changeFlagCountryCode: (flagCountryCode) =>
    ipcRenderer.invoke(AUTH_CHANNELS.flagChange, flagCountryCode),
  classicMode: (enabled) => ipcRenderer.invoke(AUTH_CHANNELS.classicMode, enabled),
  getChatTranslation: () => ipcRenderer.invoke(AUTH_CHANNELS.chatTranslationGet),
  setChatTranslation: (language) => ipcRenderer.invoke(AUTH_CHANNELS.chatTranslationSet, language),
  restore: () => ipcRenderer.invoke(AUTH_CHANNELS.restore),
  logout: () => ipcRenderer.invoke(AUTH_CHANNELS.logout)
}

const antiCheat: AntiCheatApi = {
  getDeviceStatus: () => ipcRenderer.invoke(ANTICHEAT_CHANNELS.deviceStatus)
}

const rewards: RewardInboxApi = {
  pending: () => ipcRenderer.invoke(REWARD_CHANNELS.pending),
  consume: (ids) => ipcRenderer.invoke(REWARD_CHANNELS.consume, ids)
}

const dailyQuests: DailyQuestsApi = {
  get: () => ipcRenderer.invoke(DAILY_QUEST_CHANNELS.get)
}

const matchmaking: MatchmakingApi = {
  joinWarmup: (mode, mapIds) => ipcRenderer.invoke(MATCHMAKING_CHANNELS.joinWarmup, mode, mapIds),
  leaveWarmup: () => ipcRenderer.invoke(MATCHMAKING_CHANNELS.leaveWarmup),
  leaveFfa: (matchId) => ipcRenderer.invoke(MATCHMAKING_CHANNELS.leaveFfa, matchId),
  leaveDropIn: (matchId) => ipcRenderer.invoke(MATCHMAKING_CHANNELS.leaveDropIn, matchId),
  connect: () => ipcRenderer.invoke(MATCHMAKING_CHANNELS.connect),
  getNodes: () => ipcRenderer.invoke(MATCHMAKING_CHANNELS.getNodes),
  getActivity: (regions) => ipcRenderer.invoke(MATCHMAKING_CHANNELS.getActivity, regions),
  getOnlinePlayers: () => ipcRenderer.invoke(MATCHMAKING_CHANNELS.getOnlinePlayers),
  selectNode: (nodeId) => ipcRenderer.invoke(MATCHMAKING_CHANNELS.selectNode, nodeId),
  getPreferences: () => ipcRenderer.invoke(MATCHMAKING_CHANNELS.getPreferences),
  setAllowRegionExpansion: (value) =>
    ipcRenderer.invoke(MATCHMAKING_CHANNELS.setAllowRegionExpansion, value),
  joinQueue: (mode, mapIds, allowRegionExpansion, preferredRegion, eligibleRegions, withBots) =>
    ipcRenderer.invoke(
      MATCHMAKING_CHANNELS.joinQueue,
      mode,
      mapIds,
      allowRegionExpansion,
      preferredRegion,
      eligibleRegions,
      withBots
    ),
  playWithBots: () => ipcRenderer.invoke(MATCHMAKING_CHANNELS.playWithBots),
  leaveQueue: () => ipcRenderer.invoke(MATCHMAKING_CHANNELS.leaveQueue),
  getQueueStatus: () => ipcRenderer.invoke(MATCHMAKING_CHANNELS.getQueueStatus),
  getMaps: () => ipcRenderer.invoke(MATCHMAKING_CHANNELS.getMaps),
  respondReady: (matchId, accepted) =>
    ipcRenderer.invoke(MATCHMAKING_CHANNELS.respondReady, matchId, accepted),
  reconnectGame: () => ipcRenderer.invoke(MATCHMAKING_CHANNELS.reconnectGame),
  copyConnection: (matchId) => ipcRenderer.invoke(MATCHMAKING_CHANNELS.copyConnection, matchId),
  reportPlayer: (matchId, targetPlayerId, reason, description) =>
    ipcRenderer.invoke(
      MATCHMAKING_CHANNELS.reportPlayer,
      matchId,
      targetPlayerId,
      reason,
      description
    ),
  voiceJoin: (context) => ipcRenderer.invoke(MATCHMAKING_CHANNELS.voiceJoin, context),
  voiceLeave: () => ipcRenderer.invoke(MATCHMAKING_CHANNELS.voiceLeave),
  voiceSignal: (targetPlayerId, signalType, signal) =>
    ipcRenderer.invoke(MATCHMAKING_CHANNELS.voiceSignal, targetPlayerId, signalType, signal),
  onEvent: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, message: MatchmakingEvent): void =>
      listener(message)
    ipcRenderer.on(MATCHMAKING_CHANNELS.event, handler)
    return () => ipcRenderer.removeListener(MATCHMAKING_CHANNELS.event, handler)
  }
}

const windowApi: WindowApi = {
  maximize: () => ipcRenderer.invoke(WINDOW_CHANNELS.maximize),
  focus: () => ipcRenderer.invoke(WINDOW_CHANNELS.focus),
  openCounterStrikeSteamStore: () =>
    ipcRenderer.invoke(WINDOW_CHANNELS.openCounterStrikeSteamStore),
  exit: () => ipcRenderer.invoke(WINDOW_CHANNELS.exit)
}

const models: ModelApi = {
  read: (relativePath) => ipcRenderer.invoke(MODEL_CHANNELS.read, relativePath),
  readThumbnail: (cacheKey) => ipcRenderer.invoke(MODEL_CHANNELS.readThumbnail, cacheKey),
  writeThumbnail: (cacheKey, png) =>
    ipcRenderer.invoke(MODEL_CHANNELS.writeThumbnail, cacheKey, png)
}

const party: PartyApi = {
  get: () => ipcRenderer.invoke(PARTY_CHANNELS.get),
  getInvitations: () => ipcRenderer.invoke(PARTY_CHANNELS.getInvitations),
  invite: (username) => ipcRenderer.invoke(PARTY_CHANNELS.invite, username),
  respond: (invitationId, decision) =>
    ipcRenderer.invoke(PARTY_CHANNELS.respond, invitationId, decision),
  leave: () => ipcRenderer.invoke(PARTY_CHANNELS.leave),
  sendMessage: (message) => ipcRenderer.invoke(PARTY_CHANNELS.sendMessage, message),
  sendGlobalMessage: (message, scope) =>
    ipcRenderer.invoke(PARTY_CHANNELS.sendGlobalMessage, message, scope),
  setGlobalChatLanguage: (language) =>
    ipcRenderer.invoke(PARTY_CHANNELS.setGlobalChatLanguage, language),
  onDiscordJoinResult: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      result: Parameters<typeof listener>[0]
    ): void => listener(result)
    ipcRenderer.on(PARTY_CHANNELS.discordJoinResult, handler)
    return () => ipcRenderer.removeListener(PARTY_CHANNELS.discordJoinResult, handler)
  }
}

const customGames: CustomGamesApi = {
  list: (selectedNodeId) => ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.list, selectedNodeId),
  mine: (host) => ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.mine, host),
  getChatHistory: (roomId, host) =>
    ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.chatHistory, roomId, host),
  sendChatMessage: (roomId, message, host) =>
    ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.chatSend, roomId, message, host),
  create: (settings) => ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.create, settings),
  update: (roomId, settings, host) =>
    ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.update, roomId, settings, host),
  join: (roomId, password, host) =>
    ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.join, roomId, password, host),
  leave: (roomId, host) => ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.leave, roomId, host),
  start: (roomId, host) => ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.start, roomId, host),
  addBot: (roomId, host) => ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.addBot, roomId, host),
  setTeamCapacity: (roomId, team, capacity, host) =>
    ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.setTeamCapacity, roomId, team, capacity, host),
  setBotDifficulty: (roomId, playerId, difficulty, host) =>
    ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.setBotDifficulty, roomId, playerId, difficulty, host),
  moveMember: (roomId, playerId, team, host) =>
    ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.moveMember, roomId, playerId, team, host),
  moveServer: (roomId, targetNodeId, host) =>
    ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.moveServer, roomId, targetNodeId, host),
  kick: (roomId, playerId, host) =>
    ipcRenderer.invoke(CUSTOM_GAME_CHANNELS.kick, roomId, playerId, host)
}

const friends: FriendsApi = {
  list: () => ipcRenderer.invoke(FRIEND_CHANNELS.list),
  search: (query) => ipcRenderer.invoke(FRIEND_CHANNELS.search, query),
  request: (playerId) => ipcRenderer.invoke(FRIEND_CHANNELS.request, playerId),
  accept: (requestId) => ipcRenderer.invoke(FRIEND_CHANNELS.accept, requestId),
  discard: (requestId) => ipcRenderer.invoke(FRIEND_CHANNELS.discard, requestId),
  remove: (playerId) => ipcRenderer.invoke(FRIEND_CHANNELS.remove, playerId),
  getChatHistory: (playerId) => ipcRenderer.invoke(FRIEND_CHANNELS.chatHistory, playerId),
  announce: (message, requestId) =>
    ipcRenderer.invoke(FRIEND_CHANNELS.announce, message, requestId),
  sendChatMessage: (playerId, message) =>
    ipcRenderer.invoke(FRIEND_CHANNELS.chatSend, playerId, message),
  requestAttention: () => ipcRenderer.invoke(FRIEND_CHANNELS.requestAttention)
}

const gameSettings: GameSettingsApi = {
  setDisplay: (preferences) => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.setDisplay, preferences),
  get: () => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.get),
  chooseFolder: () => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.chooseFolder),
  installNextClient: () => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.installNextClient),
  cancelNextClientInstall: () => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.cancelNextClientInstall),
  detectNextClient: () => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.detectNextClient),
  onNextClientInstallProgress: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      progress: NextClientInstallProgress
    ): void => listener(progress)
    ipcRenderer.on(GAME_SETTINGS_CHANNELS.nextClientInstallProgress, handler)
    return () =>
      ipcRenderer.removeListener(GAME_SETTINGS_CHANNELS.nextClientInstallProgress, handler)
  },
  save: (folderPath) => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.save, folderPath),
  nativeSessionStatus: (id) => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.nativeSessionStatus, id),
  setNativeVoice: (preferences) =>
    ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.setNativeVoice, preferences),
  setVoicePttKey: (key) => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.setVoicePttKey, key),
  getCvars: () => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.getCvars),
  saveCvars: (cvars) => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.saveCvars, cvars),
  setCrosshair: (profile) => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.setCrosshair, profile),
  setNextClientIntegration: (enabled) =>
    ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.setNextClientIntegration, enabled),
  completeSetup: (mode) => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.completeSetup, mode),
  setPlayerPingKey: (key) => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.setPlayerPingKey, key),
  setFastSwitch: (enabled) => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.setFastSwitch, enabled),
  setCustomScoreboard: (enabled) =>
    ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.setCustomScoreboard, enabled),
  setLightweightHud: (enabled) =>
    ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.setLightweightHud, enabled),
  setKillCards: (enabled) => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.setKillCards, enabled),
  getAssetSyncStatus: () => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.getAssetSyncStatus),
  syncAssets: (mode, game) => ipcRenderer.invoke(GAME_SETTINGS_CHANNELS.syncAssets, mode, game),
  onAssetSyncProgress: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: SkinAssetSyncProgress): void =>
      listener(progress)
    ipcRenderer.on(GAME_SETTINGS_CHANNELS.assetSyncProgress, handler)
    return () => ipcRenderer.removeListener(GAME_SETTINGS_CHANNELS.assetSyncProgress, handler)
  }
}

const matchHistory: MatchHistoryApi = {
  watchDemo: (matchId) => ipcRenderer.invoke(MATCH_HISTORY_CHANNELS.watchDemo, matchId),
  get: () => ipcRenderer.invoke(MATCH_HISTORY_CHANNELS.get),
  getSummary: (matchId) => ipcRenderer.invoke(MATCH_HISTORY_CHANNELS.getSummary, matchId),
  getPlayerProfile: (playerId) =>
    ipcRenderer.invoke(MATCH_HISTORY_CHANNELS.getPlayerProfile, playerId),
  getSurvey: (matchId) => ipcRenderer.invoke(MATCH_HISTORY_CHANNELS.getSurvey, matchId),
  getPendingSurvey: () => ipcRenderer.invoke(MATCH_HISTORY_CHANNELS.getPendingSurvey),
  submitSurvey: (matchId, funRating, fairnessRating, comment) =>
    ipcRenderer.invoke(
      MATCH_HISTORY_CHANNELS.submitSurvey,
      matchId,
      funRating,
      fairnessRating,
      comment
    )
}

const liveWatch: LiveWatchApi = {
  games: () => ipcRenderer.invoke(LIVE_WATCH_CHANNELS.games),
  recent: (before) => ipcRenderer.invoke(LIVE_WATCH_CHANNELS.recent, before),
  part: (game, kind, from) => ipcRenderer.invoke(LIVE_WATCH_CHANNELS.part, game, kind, from),
  status: (game) => ipcRenderer.invoke(LIVE_WATCH_CHANNELS.status, game),
  shot: (game) => ipcRenderer.invoke(LIVE_WATCH_CHANNELS.shot, game),
  sendShot: (game, picture) => ipcRenderer.invoke(LIVE_WATCH_CHANNELS.sendShot, game, picture)
}

const replayViewer: ReplayViewerApi = {
  demo: (matchId) => ipcRenderer.invoke(REPLAY_VIEWER_CHANNELS.demo, matchId),
  savedMatches: () => ipcRenderer.invoke(REPLAY_VIEWER_CHANNELS.savedMatches),
  savedGames: () => ipcRenderer.invoke(REPLAY_VIEWER_CHANNELS.savedGames),
  savedPicture: (matchId) => ipcRenderer.invoke(REPLAY_VIEWER_CHANNELS.savedPicture, matchId),
  storage: () => ipcRenderer.invoke(REPLAY_VIEWER_CHANNELS.storage),
  setStorage: (preference) => ipcRenderer.invoke(REPLAY_VIEWER_CHANNELS.setStorage, preference),
  exporting: (active) => ipcRenderer.invoke(REPLAY_VIEWER_CHANNELS.exporting, active),
  localGameFile: (path, game) =>
    ipcRenderer.invoke(REPLAY_VIEWER_CHANNELS.localGameFile, path, game),
  serverGameFile: (path, game) =>
    ipcRenderer.invoke(REPLAY_VIEWER_CHANNELS.serverGameFile, path, game),
  canOpenInGame: async () => true
}

const skins: SkinsApi = {
  stickers: () => ipcRenderer.invoke(STICKER_CHANNELS.snapshot),
  stickerBuy: (id, input) => ipcRenderer.invoke(STICKER_CHANNELS.buy, id, input),
  stickerRemove: (id) => ipcRenderer.invoke(STICKER_CHANNELS.remove, id),
  stickerApply: (id, weaponKey, projection, gameVersion, sourceSha256) =>
    ipcRenderer.invoke(
      STICKER_CHANNELS.apply,
      id,
      weaponKey,
      projection,
      gameVersion,
      sourceSha256
    ),
  stickerImage: (path) => ipcRenderer.invoke(STICKER_CHANNELS.image, path),
  collections: () => ipcRenderer.invoke(SKIN_CHANNELS.collections),
  collection: (id) => ipcRenderer.invoke(SKIN_CHANNELS.collection, id),
  collectionQuote: (id, currency) =>
    ipcRenderer.invoke(SKIN_CHANNELS.collectionQuote, id, currency),
  collectionBuy: (id, input) => ipcRenderer.invoke(SKIN_CHANNELS.collectionBuy, id, input),
  musicKits: () => ipcRenderer.invoke(SKIN_CHANNELS.musicKits),
  musicBuy: (id, price, currency) =>
    ipcRenderer.invoke(SKIN_CHANNELS.musicBuy, id, price, currency),
  musicEquip: (id, team) => ipcRenderer.invoke(SKIN_CHANNELS.musicEquip, id, team),
  musicMix: (mix) => ipcRenderer.invoke(SKIN_CHANNELS.musicMix, mix),
  musicPreview: (id, event) => ipcRenderer.invoke(SKIN_CHANNELS.musicPreview, id, event),
  payments: () => ipcRenderer.invoke(SKIN_CHANNELS.payments),
  withdrawalOptions: () => ipcRenderer.invoke(SKIN_CHANNELS.withdrawalOptions),
  withdrawalHistory: () => ipcRenderer.invoke(SKIN_CHANNELS.withdrawalHistory),
  createWithdrawal: (input) => ipcRenderer.invoke(SKIN_CHANNELS.createWithdrawal, input),
  createManualPayment: (requestId, methodId, amount, localMinor) =>
    ipcRenderer.invoke(SKIN_CHANNELS.createManualPayment, requestId, methodId, amount, localMinor),
  submitManualPayment: (id, senderName, reference) =>
    ipcRenderer.invoke(SKIN_CHANNELS.submitManualPayment, id, senderName, reference),
  cancelManualPayment: (id) => ipcRenderer.invoke(SKIN_CHANNELS.cancelManualPayment, id),
  createPayment: (requestId, amount, provider) =>
    ipcRenderer.invoke(SKIN_CHANNELS.createPayment, requestId, amount, provider),
  refreshPayment: (id, provider) => ipcRenderer.invoke(SKIN_CHANNELS.refreshPayment, id, provider),
  list: (weaponKey) => ipcRenderer.invoke(SKIN_CHANNELS.list, weaponKey),
  previewImageAccess: () => ipcRenderer.invoke(SKIN_CHANNELS.previewImageAccess),
  uploadPreviewImage: (skinId, revision, png) =>
    ipcRenderer.invoke(SKIN_CHANNELS.uploadPreviewImage, skinId, revision, png),
  mine: (gameVersion) => ipcRenderer.invoke(SKIN_CHANNELS.mine, gameVersion),
  resaleQuote: (skinId) => ipcRenderer.invoke(SKIN_CHANNELS.resaleQuote, skinId),
  sell: (skinId, quote) => ipcRenderer.invoke(SKIN_CHANNELS.sell, skinId, quote),
  setCharacter: (team, model, gameVersion) =>
    ipcRenderer.invoke(SKIN_CHANNELS.setCharacter, team, model, gameVersion),
  getLobbyLoadout: () => ipcRenderer.invoke(SKIN_CHANNELS.getLobbyLoadout),
  unlock: (skinId, currency) => ipcRenderer.invoke(SKIN_CHANNELS.unlock, skinId, currency),
  equip: (skinId, gameVersion) => ipcRenderer.invoke(SKIN_CHANNELS.equip, skinId, gameVersion),
  unequip: (skinId, gameVersion) => ipcRenderer.invoke(SKIN_CHANNELS.unequip, skinId, gameVersion),
  previewModel: (skinId, kind) => ipcRenderer.invoke(SKIN_CHANNELS.previewModel, skinId, kind),
  previewActionSound: (skinId) => ipcRenderer.invoke(SKIN_CHANNELS.previewActionSound, skinId),
  previewExplosionSprite: (skinId) =>
    ipcRenderer.invoke(SKIN_CHANNELS.previewExplosionSprite, skinId),
  setLobbyWeapon: (skinId) => ipcRenderer.invoke(SKIN_CHANNELS.setLobbyWeapon, skinId),
  setLobbyWeaponKey: (weaponKey) => ipcRenderer.invoke(SKIN_CHANNELS.setLobbyWeaponKey, weaponKey),
  setLobbyPlayerModel: (modelPath) =>
    ipcRenderer.invoke(SKIN_CHANNELS.setLobbyPlayerModel, modelPath),
  pendingGift: () => ipcRenderer.invoke(SKIN_CHANNELS.pendingGift),
  claimGift: (giftId, skinId) => ipcRenderer.invoke(SKIN_CHANNELS.claimGift, giftId, skinId)
}

const updater: UpdaterApi = {
  getCurrentVersion: () => ipcRenderer.invoke(UPDATE_CHANNELS.getCurrentVersion),
  getStatus: () => ipcRenderer.invoke(UPDATE_CHANNELS.getStatus),
  getNewerVersion: () => ipcRenderer.invoke(UPDATE_CHANNELS.getNewerVersion),
  checkAfterGameAtLobby: () => ipcRenderer.invoke(UPDATE_CHANNELS.checkAfterGameAtLobby),
  restartAndInstall: () => ipcRenderer.invoke(UPDATE_CHANNELS.restartAndInstall),
  retry: () => ipcRenderer.invoke(UPDATE_CHANNELS.retry),
  openDownload: () => ipcRenderer.invoke(UPDATE_CHANNELS.openDownload),
  rendererReady: () => ipcRenderer.invoke(UPDATE_CHANNELS.rendererReady),
  onStatus: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      status: Parameters<typeof listener>[0]
    ): void => listener(status)
    ipcRenderer.on(UPDATE_CHANNELS.status, handler)
    return () => ipcRenderer.removeListener(UPDATE_CHANNELS.status, handler)
  }
}

const leaderboard: LeaderboardApi = {
  getMatchStanding: (id) => ipcRenderer.invoke(LEADERBOARD_CHANNELS.getMatchStanding, id),
  getTopMmr: (continentOf) => ipcRenderer.invoke(LEADERBOARD_CHANNELS.getTopMmr, continentOf),
  getFeaturedLadder: () => ipcRenderer.invoke(LEADERBOARD_CHANNELS.getFeaturedLadder),
  getMmrHistoryAccess: () => ipcRenderer.invoke(LEADERBOARD_CHANNELS.getMmrHistoryAccess),
  getMmrHistory: (range, playerIds) =>
    ipcRenderer.invoke(LEADERBOARD_CHANNELS.getMmrHistory, range, playerIds),
  downloadMmrHistory: (range) => ipcRenderer.invoke(LEADERBOARD_CHANNELS.downloadMmrHistory, range)
}

const news: NewsApi = {
  getPreview: () => ipcRenderer.invoke(NEWS_CHANNELS.getPreview),
  getAll: () => ipcRenderer.invoke(NEWS_CHANNELS.getAll),
  getVisibility: () => ipcRenderer.invoke(NEWS_CHANNELS.getVisibility)
}

const redeemCodes: RedeemCodesApi = {
  redeem: (code) => ipcRenderer.invoke(REDEEM_CODE_CHANNELS.redeem, code)
}

const operations: OperationsApi = {
  getActive: () => ipcRenderer.invoke(OPERATION_CHANNELS.getActive),
  getMine: () => ipcRenderer.invoke(OPERATION_CHANNELS.getMine),
  markViewed: (operationId, viewedPoints) =>
    ipcRenderer.invoke(OPERATION_CHANNELS.markViewed, operationId, viewedPoints)
}

const diagnosticLogs: DiagnosticLogsApi = {
  compatibility: (game) => ipcRenderer.invoke(DIAGNOSTIC_LOG_CHANNELS.compatibility, game),
  get: () => ipcRenderer.invoke(DIAGNOSTIC_LOG_CHANNELS.get),
  report: (description, rendererLogs, matchId, images, compatibilityId, contact) =>
    ipcRenderer.invoke(
      DIAGNOSTIC_LOG_CHANNELS.report,
      description,
      rendererLogs,
      matchId,
      images,
      compatibilityId,
      contact
    )
}

const adminDemos: AdminDemosApi = {
  list: (page) => ipcRenderer.invoke(ADMIN_DEMO_CHANNELS.list, page),
  watch: (id) => ipcRenderer.invoke(ADMIN_DEMO_CHANNELS.watch, id),
  replay: (id) => ipcRenderer.invoke(ADMIN_DEMO_CHANNELS.replay, id),
  reviewList: (filters) => ipcRenderer.invoke(ADMIN_DEMO_CHANNELS.reviewList, filters),
  reviewDetail: (playerId) => ipcRenderer.invoke(ADMIN_DEMO_CHANNELS.reviewDetail, playerId),
  decide: (playerId, status, note) =>
    ipcRenderer.invoke(ADMIN_DEMO_CHANNELS.decide, playerId, status, note),
  reverseBan: (playerId, note) => ipcRenderer.invoke(ADMIN_DEMO_CHANNELS.reverseBan, playerId, note)
}
const partnerServers: PartnerServersApi = {
  list: (communityId) => ipcRenderer.invoke(PARTNER_SERVER_CHANNELS.list, communityId),
  connect: (id, groupId, communityId) =>
    ipcRenderer.invoke(PARTNER_SERVER_CHANNELS.connect, id, groupId, communityId),
  startGroup: (id) => ipcRenderer.invoke(PARTNER_SERVER_CHANNELS.startGroup, id),
  pendingGroup: () => ipcRenderer.invoke(PARTNER_SERVER_CHANNELS.pendingGroup),
  getGroup: (id) => ipcRenderer.invoke(PARTNER_SERVER_CHANNELS.getGroup, id),
  respondGroup: (id, accepted) =>
    ipcRenderer.invoke(PARTNER_SERVER_CHANNELS.respondGroup, id, accepted),
  markLaunched: (id) => ipcRenderer.invoke(PARTNER_SERVER_CHANNELS.markLaunched, id),
  presence: () => ipcRenderer.invoke(PARTNER_SERVER_CHANNELS.presence)
}
const communityChat: CommunityChatApi = {
  members: (page, communityId) =>
    ipcRenderer.invoke(COMMUNITY_CHAT_CHANNELS.members, page, communityId),
  kickMember: (communityId, playerId) =>
    ipcRenderer.invoke(COMMUNITY_CHAT_CHANNELS.kickMember, communityId, playerId),
  history: () => ipcRenderer.invoke(COMMUNITY_CHAT_CHANNELS.history),
  send: (id, message) => ipcRenderer.invoke(COMMUNITY_CHAT_CHANNELS.send, id, message)
}
const legacyGame: LegacyGameApi = {
  get: () => ipcRenderer.invoke(LEGACY_GAME_CHANNELS.get),
  choose: () => ipcRenderer.invoke(LEGACY_GAME_CHANNELS.choose),
  install: (chooseWonSource = false, chooseDestination = false) =>
    ipcRenderer.invoke(LEGACY_GAME_CHANNELS.install, chooseWonSource, chooseDestination),
  onInstallProgress: (listener) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      progress: NextClientInstallProgress
    ): void => listener(progress)
    ipcRenderer.on(LEGACY_GAME_CHANNELS.progress, handler)
    return () => ipcRenderer.removeListener(LEGACY_GAME_CHANNELS.progress, handler)
  },
  launch: () => ipcRenderer.invoke(LEGACY_GAME_CHANNELS.launch),
  openDownload: () => ipcRenderer.invoke(LEGACY_GAME_CHANNELS.openDownload),
  editDisplayFix: () => ipcRenderer.invoke(LEGACY_GAME_CHANNELS.editDisplayFix),
  resetDisplayFix: () => ipcRenderer.invoke(LEGACY_GAME_CHANNELS.resetDisplayFix),
  preferredGame: () => ipcRenderer.invoke(LEGACY_GAME_CHANNELS.preferredGame)
}

const pCashBets: PCashBetsApi = {
  get: (id) => ipcRenderer.invoke(PCASH_BET_CHANNELS.get, id),
  place: (id, input) => ipcRenderer.invoke(PCASH_BET_CHANNELS.place, id, input)
}

const api = {
  pCashBets,
  legacyGame,
  partnerServers,
  communityChat,
  adminDemos,
  auth,
  partnerBranding,
  communityMembership,
  communityDirectory,
  antiCheat,
  cases: {
    preview: (id) => ipcRenderer.invoke(CASE_CHANNELS.preview, id),
    shop: () => ipcRenderer.invoke(CASE_CHANNELS.shop),
    buy: (id, input) => ipcRenderer.invoke(CASE_CHANNELS.buy, id, input),
    inventory: () => ipcRenderer.invoke(CASE_CHANNELS.inventory),
    open: (id) => ipcRenderer.invoke(CASE_CHANNELS.open, id)
  } satisfies CasesApi,
  rewards,
  dailyQuests,
  customGames,
  friends,
  gameSettings,
  leaderboard,
  matchmaking,
  matchHistory,
  replayViewer,
  liveWatch,
  models,
  news,
  operations,
  party,
  redeemCodes,
  skins,
  updater,
  window: windowApi,
  diagnosticLogs
}

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-expect-error This branch is only used when context isolation is disabled.
  window.api = api
}
