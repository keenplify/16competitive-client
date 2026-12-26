import type { PlayerPingKey } from './player-ping'
import type { CrosshairProfile } from './crosshair'
import type { GameDisplayPreferences, GameResolution } from './game-display'

export const GAME_SETTINGS_CHANNELS = {
  getCvars: 'game-settings:get-cvars',
  saveCvars: 'game-settings:save-cvars',
  get: 'game-settings:get',
  chooseFolder: 'game-settings:choose-folder',
  installNextClient: 'game-settings:install-nextclient',
  cancelNextClientInstall: 'game-settings:cancel-nextclient-install',
  detectNextClient: 'game-settings:detect-nextclient',
  nextClientInstallProgress: 'game-settings:nextclient-install-progress',
  save: 'game-settings:save',
  setVoicePttKey: 'game-settings:set-voice-ptt-key',
  setNativeVoice: 'game-settings:set-native-voice',
  nativeSessionStatus: 'game-settings:native-session-status',
  setCrosshair: 'game-settings:set-crosshair',
  setNextClientIntegration: 'game-settings:set-nextclient-integration',
  setFastSwitch: 'game-settings:set-fast-switch',
  setPlayerPingKey: 'game-settings:set-player-ping-key',
  setKillCards: 'game-settings:set-kill-cards',
  setLightweightHud: 'game-settings:set-lightweight-hud',
  setCustomScoreboard: 'game-settings:set-custom-scoreboard',
  setDisplay: 'game-settings:set-display',
  completeSetup: 'game-settings:complete-setup',
  getAssetSyncStatus: 'game-settings:get-asset-sync-status',
  syncAssets: 'game-settings:sync-assets',
  assetSyncProgress: 'game-settings:asset-sync-progress'
} as const

export type SetupMode = 'recommended' | 'custom'
export type ClientType = 'steam' | 'nextclient' | 'standalone'

export interface GameSettings {
  display: GameDisplayPreferences
  currentDisplayResolution: GameResolution
  cs16ExecutablePath: string | null
  cs16FolderPath: string | null
  configFilePath: string
  voicePttKey: string
  voicePttKeys: string[]
  playerPingKey: PlayerPingKey
  crosshair: CrosshairProfile
  nextClientDetected: boolean
  nextClientIntegrationEnabled: boolean
  nextClientIntegrationDisabledReason: string | null
  fastSwitchEnabled: boolean
  fastSwitchManaged: boolean
  customScoreboardEnabled?: boolean
  lightweightHud: boolean
  killCardsEnabled: boolean
  setupCompleted: boolean
  setupMode: SetupMode | null
  clientType: ClientType | null
  /** True when the selected NextClient is the pNextClient copy the launcher installed. */
  nextClientFork?: boolean
  platform: 'win32' | 'linux' | 'darwin' | 'other'
}

export interface NextClientInstallProgress {
  phase: 'checking_source' | 'downloading' | 'extracting' | 'launching'
  downloadedBytes: number
  totalBytes: number | null
}

export type SkinAssetSyncMode = 'download' | 'repair'

export interface SkinAssetSyncProgress {
  downloaded?: boolean
  matchId?: string
  status: 'idle' | 'syncing' | 'ready' | 'error'
  completedFiles: number
  totalFiles: number
  currentFile?: string
  errorCode?: string
  message?: string
}

export interface GameSettingsApi {
  setDisplay(preferences: GameDisplayPreferences): Promise<GameSettings>
  getCvars(): Promise<Record<string, number>>
  saveCvars(cvars: Record<string, number>): Promise<Record<string, number>>
  get(): Promise<GameSettings>
  chooseFolder(): Promise<string | null>
  installNextClient(): Promise<GameSettings | void>
  cancelNextClientInstall(): Promise<void>
  detectNextClient(): Promise<string | null>
  onNextClientInstallProgress(listener: (progress: NextClientInstallProgress) => void): () => void
  save(folderPath: string): Promise<GameSettings>
  setVoicePttKey(key: string): Promise<GameSettings>
  nativeSessionStatus(id: string): Promise<{ owned: boolean; connected: boolean }>
  setNativeVoice(preferences: import('./native-voice').NativeVoicePreferences): Promise<void>
  setCrosshair(profile: CrosshairProfile): Promise<GameSettings>
  setNextClientIntegration(enabled: boolean): Promise<GameSettings>
  setFastSwitch(enabled: boolean): Promise<GameSettings>
  setPlayerPingKey(key: PlayerPingKey): Promise<GameSettings>
  setCustomScoreboard(enabled: boolean): Promise<GameSettings>
  setLightweightHud(enabled: boolean): Promise<GameSettings>
  setKillCards(enabled: boolean): Promise<GameSettings>
  completeSetup(mode: SetupMode): Promise<GameSettings>
  canSyncAssets?(): boolean
  getAssetSyncStatus(): Promise<SkinAssetSyncProgress>
  syncAssets(mode: SkinAssetSyncMode, game?: import('./game-version').GameVersion): Promise<void>
  onAssetSyncProgress(listener: (progress: SkinAssetSyncProgress) => void): () => void
}
