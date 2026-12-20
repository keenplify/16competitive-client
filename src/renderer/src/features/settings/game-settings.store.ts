import { configuredGames } from './game-availability'
import { toast } from 'react-toastify'
import { translate, useLanguageStore } from '../i18n/i18n'
import { DEFAULT_PLAYER_PING_KEY, type PlayerPingKey } from '../../../../shared/player-ping'
import { create } from 'zustand'
import { isWebRuntime } from '../../web-runtime'
import type { GameDisplayPreferences, GameResolution } from '../../../../shared/game-display'
import { DEFAULT_CROSSHAIR, type CrosshairProfile } from '../../../../shared/crosshair'
import type {
  ClientType,
  GameSettings,
  NextClientInstallProgress,
  SetupMode
} from '../../../../shared/game-settings'

type NextClientInstallStatus =
  | 'idle'
  | 'checking_source'
  | 'downloading'
  | 'extracting'
  | 'launching'
  | 'waiting'
  | 'detecting'
  | 'ready'
  | 'error'

let nextClientDetectionRun = 0
let settingsRevision = 0

interface GameSettingsState {
  display: GameDisplayPreferences
  currentDisplayResolution: GameResolution
  displayStatus: 'idle' | 'saving' | 'error'
  setDisplay: (preferences: GameDisplayPreferences) => Promise<void>
  folderPath: string
  savedPath: string | null
  configFilePath: string | null
  status: 'idle' | 'loading' | 'choosing' | 'saving'
  loaded: boolean
  error: string | null
  notice: string | null
  requiresGameSetup: boolean
  crosshair: CrosshairProfile
  nextClientDetected: boolean
  nextClientIntegrationEnabled: boolean
  nextClientIntegrationDisabledReason: string | null
  playerPingKey: PlayerPingKey
  pingSaving: boolean
  pingSaveFailed: boolean
  setPlayerPingKey: (key: PlayerPingKey) => Promise<void>
  fastSwitchEnabled: boolean
  fastSwitchManaged: boolean
  customScoreboardEnabled: boolean | undefined
  customScoreboardStatus: 'idle' | 'saving' | 'error'
  setCustomScoreboard: (enabled: boolean) => Promise<void>
  lightweightHud: boolean
  lightweightHudStatus: 'idle' | 'saving' | 'error'
  killCardsSaving: boolean
  killCardsEnabled: boolean
  setupCompleted: boolean
  setupMode: SetupMode | null
  clientType: ClientType | null
  nextClientFork: boolean
  platform: 'win32' | 'linux' | 'darwin' | 'other'
  nextClientInstallStatus: NextClientInstallStatus
  nextClientInstallProgress: NextClientInstallProgress | null
  nextClientInstallError: string | null
  setCrosshair: (profile: CrosshairProfile) => Promise<void>
  setNextClientIntegration: (enabled: boolean) => Promise<void>
  setFastSwitch: (enabled: boolean) => Promise<void>
  setLightweightHud: (enabled: boolean) => Promise<void>
  setKillCards: (enabled: boolean) => Promise<void>
  load: () => Promise<void>
  choose: () => Promise<void>
  save: () => Promise<GameSettings | null>
  completeSetup: (mode: SetupMode) => Promise<boolean>
  installNextClient: () => Promise<void>
  detectNextClient: () => Promise<boolean>
  cancelNextClientDetection: () => void
  promptToConfigureForMatch: () => void
}

const message = (error: unknown): string =>
  error instanceof Error
    ? error.message.replace(/^Error invoking remote method '.+?': Error: /, '')
    : 'Request failed.'

const selectedInstallation = (settings: GameSettings) => ({
  folderPath: settings.cs16FolderPath ?? '',
  savedPath: settings.cs16FolderPath,
  configFilePath: settings.configFilePath,
  crosshair: settings.crosshair,
  nextClientDetected: settings.nextClientDetected,
  nextClientIntegrationEnabled: settings.nextClientIntegrationEnabled,
  nextClientIntegrationDisabledReason: settings.nextClientIntegrationDisabledReason,
  playerPingKey: settings.playerPingKey,
  fastSwitchEnabled: settings.fastSwitchEnabled,
  fastSwitchManaged: settings.fastSwitchManaged,
  customScoreboardEnabled: settings.customScoreboardEnabled,
  lightweightHud: settings.lightweightHud,
  killCardsEnabled: settings.killCardsEnabled,
  setupCompleted: settings.setupCompleted,
  setupMode: settings.setupMode,
  clientType: settings.clientType,
  nextClientFork: settings.nextClientFork === true,
  platform: settings.platform
})

const verifiedNextClient = (settings: GameSettings | null): boolean =>
  Boolean(settings?.nextClientDetected && settings.cs16FolderPath && settings.cs16ExecutablePath)

export const useGameSettingsStore = create<GameSettingsState>((set, get) => ({
  display: { resolution: 'current', widescreen: true },
  currentDisplayResolution: { width: 1920, height: 1080 },
  displayStatus: 'idle',
  setDisplay: async (preferences) => {
    if (get().displayStatus === 'saving') return
    set({ displayStatus: 'saving' })
    try {
      const settings = await window.api.gameSettings.setDisplay(preferences)
      set({
        display: settings.display,
        currentDisplayResolution: settings.currentDisplayResolution,
        displayStatus: 'idle'
      })
    } catch {
      set({ displayStatus: 'error' })
    }
  },
  folderPath: '',
  savedPath: null,
  configFilePath: null,
  status: 'idle',
  loaded: false,
  error: null,
  notice: null,
  requiresGameSetup: false,
  crosshair: DEFAULT_CROSSHAIR,
  nextClientDetected: false,
  nextClientIntegrationEnabled: true,
  nextClientIntegrationDisabledReason: null,
  playerPingKey: DEFAULT_PLAYER_PING_KEY,
  pingSaving: false,
  pingSaveFailed: false,
  fastSwitchEnabled: true,
  fastSwitchManaged: true,
  customScoreboardEnabled: undefined,
  customScoreboardStatus: 'idle',
  lightweightHud: true,
  lightweightHudStatus: 'idle',
  killCardsSaving: false,
  killCardsEnabled: false,
  setupCompleted: false,
  setupMode: null,
  clientType: null,
  nextClientFork: false,
  platform: 'other',
  nextClientInstallStatus: 'idle',
  nextClientInstallProgress: null,
  nextClientInstallError: null,

  setCrosshair: async (profile) => {
    const settings = await window.api.gameSettings.setCrosshair(profile)
    set({ crosshair: settings.crosshair })
  },

  setNextClientIntegration: async (enabled) => {
    try {
      const settings = await window.api.gameSettings.setNextClientIntegration(enabled)
      set({
        nextClientIntegrationEnabled: settings.nextClientIntegrationEnabled,
        nextClientIntegrationDisabledReason: settings.nextClientIntegrationDisabledReason,
        notice: enabled ? 'In-game enhancements enabled.' : 'In-game enhancements disabled.',
        error: null
      })
    } catch (error) {
      set({ error: message(error) })
    }
  },

  setPlayerPingKey: async (key) => {
    if (get().pingSaving) return
    set({ pingSaving: true, pingSaveFailed: false })
    try {
      const settings = await window.api.gameSettings.setPlayerPingKey(key)
      set({ playerPingKey: settings.playerPingKey })
    } catch {
      set({ pingSaveFailed: true })
    } finally {
      set({ pingSaving: false })
    }
  },

  setFastSwitch: async (enabled) => {
    try {
      const settings = await window.api.gameSettings.setFastSwitch(enabled)
      set({
        playerPingKey: settings.playerPingKey,
        fastSwitchEnabled: settings.fastSwitchEnabled,
        fastSwitchManaged: settings.fastSwitchManaged,
        error: null
      })
    } catch (error) {
      set({ error: message(error) })
    }
  },

  setCustomScoreboard: async (enabled) => {
    const language = useLanguageStore.getState().language
    const feedback = toast.loading(translate(language, 'settings.scoreboardSaving'))
    set({ customScoreboardStatus: 'saving' })
    try {
      const settings = await window.api.gameSettings.setCustomScoreboard(enabled)
      set({
        customScoreboardEnabled: settings.customScoreboardEnabled,
        customScoreboardStatus: 'idle'
      })
      toast.update(feedback, {
        render: translate(language, 'settings.scoreboardNextMatch'),
        type: 'success',
        isLoading: false,
        autoClose: 4000
      })
    } catch {
      set({ customScoreboardStatus: 'error' })
      toast.update(feedback, {
        render: translate(language, 'settings.scoreboardError'),
        type: 'error',
        isLoading: false,
        autoClose: 6000
      })
    }
  },
  setLightweightHud: async (enabled) => {
    const language = useLanguageStore.getState().language
    const feedback = toast.loading(translate(language, 'settings.lightweightHudSaving'))
    set({ lightweightHudStatus: 'saving' })
    try {
      const settings = await window.api.gameSettings.setLightweightHud(enabled)
      set({ lightweightHud: settings.lightweightHud, lightweightHudStatus: 'idle' })
      toast.update(feedback, {
        render: translate(language, 'settings.lightweightHudNextMatch'),
        type: 'success',
        isLoading: false,
        autoClose: 4000
      })
    } catch {
      set({ lightweightHudStatus: 'error' })
      toast.update(feedback, {
        render: translate(language, 'settings.lightweightHudError'),
        type: 'error',
        isLoading: false,
        autoClose: 6000
      })
    }
  },

  setKillCards: async (enabled) => {
    if (get().killCardsSaving) return
    set({ killCardsSaving: true })
    const language = useLanguageStore.getState().language
    const feedback = toast.loading(translate(language, 'settings.killCardsSaving'))
    try {
      const settings = await window.api.gameSettings.setKillCards(enabled)
      set({ killCardsEnabled: settings.killCardsEnabled, error: null })
      toast.update(feedback, {
        render: translate(language, 'settings.killCardsSaved'),
        type: 'success',
        isLoading: false,
        autoClose: 4000
      })
    } catch {
      toast.update(feedback, {
        render: translate(language, 'settings.killCardsError'),
        type: 'error',
        isLoading: false,
        autoClose: 6000
      })
    } finally {
      set({ killCardsSaving: false })
    }
  },

  load: async () => {
    if (['loading', 'choosing', 'saving'].includes(get().status)) return
    const revision = ++settingsRevision
    const startedAt = performance.now()
    console.info('[GameSetup] settings load started')
    set({ status: 'loading', error: null })
    try {
      const settings = await window.api.gameSettings.get()
      const available = await configuredGames(settings)
      if (revision !== settingsRevision) return
      console.info('[GameSetup] settings loaded', {
        installationSelected: Boolean(settings.cs16ExecutablePath),
        setupCompleted: settings.setupCompleted,
        elapsedMs: Math.round(performance.now() - startedAt)
      })
      set({
        display: settings.display,
        currentDisplayResolution: settings.currentDisplayResolution,
        ...selectedInstallation(settings),
        status: 'idle',
        loaded: true,
        requiresGameSetup: !isWebRuntime() && available.length === 0
      })
    } catch (error) {
      if (revision !== settingsRevision) return
      console.warn('[GameSetup] settings load failed', {
        elapsedMs: Math.round(performance.now() - startedAt)
      })
      set({ status: 'idle', loaded: true, error: message(error) })
    }
  },

  choose: async () => {
    settingsRevision += 1
    nextClientDetectionRun += 1
    set({ nextClientInstallStatus: 'idle' })
    set({ status: 'choosing', error: null, notice: null })
    try {
      const folderPath = await window.api.gameSettings.chooseFolder()
      if (!folderPath) {
        set({ status: 'idle' })
        return
      }
      set({ folderPath })
      await get().save()
    } catch (error) {
      set({ status: 'idle', error: message(error) })
    }
  },

  save: async () => {
    const revision = ++settingsRevision
    const folderPath = get().folderPath
    set({ status: 'saving', error: null, notice: null })
    try {
      const settings = await window.api.gameSettings.save(folderPath)
      if (revision !== settingsRevision) return null
      set({
        ...selectedInstallation(settings),
        status: 'idle',
        requiresGameSetup: false,
        notice: 'Counter-Strike path saved.'
      })
      return settings
    } catch (error) {
      if (revision === settingsRevision) set({ status: 'idle', error: message(error) })
      return null
    }
  },

  completeSetup: async (mode) => {
    const language = useLanguageStore.getState().language
    const toastId = toast.loading(translate(language, 'gameSetup.pending'))
    set({ status: 'saving', error: null })
    try {
      const settings = await window.api.gameSettings.completeSetup(mode)
      set({
        status: 'idle',
        requiresGameSetup: false,
        setupCompleted: settings.setupCompleted,
        setupMode: settings.setupMode,
        clientType: settings.clientType,
        nextClientFork: settings.nextClientFork === true,
        nextClientIntegrationEnabled: settings.nextClientIntegrationEnabled,
        playerPingKey: settings.playerPingKey,
        fastSwitchEnabled: settings.fastSwitchEnabled,
        fastSwitchManaged: settings.fastSwitchManaged,
        customScoreboardEnabled: settings.customScoreboardEnabled,
        lightweightHud: settings.lightweightHud,
        killCardsEnabled: settings.killCardsEnabled,
        error: null
      })
      toast.update(toastId, {
        render: translate(language, 'gameSetup.done'),
        type: 'success',
        isLoading: false,
        autoClose: 4000
      })
      return true
    } catch (error) {
      set({ status: 'idle', error: message(error) })
      toast.update(toastId, {
        render: translate(language, 'gameSetup.failed'),
        type: 'error',
        isLoading: false,
        autoClose: 5000
      })
      return false
    }
  },

  installNextClient: async () => {
    const language = useLanguageStore.getState().language
    if (get().platform !== 'win32') {
      const reason = translate(language, 'nextInstall.unsupported')
      toast.error(reason)
      set({
        nextClientInstallStatus: 'error',
        nextClientInstallError: reason
      })
      return
    }
    const run = ++nextClientDetectionRun
    const feedback = toast.loading(translate(language, 'nextInstall.pending'))
    let outcome: 'ready' | 'failed' | 'cancelled' = 'cancelled'
    set({
      nextClientInstallStatus: 'checking_source',
      nextClientInstallProgress: null,
      nextClientInstallError: null
    })
    let unsubscribe: (() => void) | undefined
    try {
      unsubscribe = window.api.gameSettings.onNextClientInstallProgress((progress) => {
        if (run !== nextClientDetectionRun) return
        set({ nextClientInstallStatus: progress.phase, nextClientInstallProgress: progress })
      })
      const installed = await window.api.gameSettings.installNextClient()
      if (run !== nextClientDetectionRun) return
      if (installed) {
        if (!verifiedNextClient(installed))
          throw new Error(translate(language, 'nextInstall.failed'))
        settingsRevision += 1
        set({
          ...selectedInstallation(installed),
          status: 'idle',
          loaded: true,
          requiresGameSetup: false,
          error: null,
          nextClientInstallStatus: 'ready'
        })
        outcome = 'ready'
        return
      }
      // Older web helpers launch a separate installer and return before folder selection.
      set({ nextClientInstallStatus: 'waiting' })
      for (let attempt = 0; attempt < 200 && run === nextClientDetectionRun; attempt += 1) {
        if (get().nextClientInstallStatus === 'ready' || (await get().detectNextClient())) {
          outcome = 'ready'
          return
        }
        if (get().nextClientInstallStatus === 'error') {
          outcome = 'failed'
          return
        }
        await new Promise((resolve) => window.setTimeout(resolve, 3_000))
      }
      if (run === nextClientDetectionRun) {
        throw new Error(translate(language, 'nextInstall.failed'))
      }
    } catch (error) {
      if (run === nextClientDetectionRun) {
        outcome = 'failed'
        set({ nextClientInstallStatus: 'error', nextClientInstallError: message(error) })
      }
    } finally {
      unsubscribe?.()
      toast.update(feedback, {
        render: translate(language, `nextInstall.${outcome}`),
        type: outcome === 'ready' ? 'success' : outcome === 'failed' ? 'error' : 'info',
        isLoading: false,
        autoClose: 5000
      })
    }
  },

  detectNextClient: async () => {
    if (get().nextClientInstallStatus === 'detecting') return false
    const run = nextClientDetectionRun
    set({ nextClientInstallStatus: 'detecting', nextClientInstallError: null })
    try {
      const folder = await window.api.gameSettings.detectNextClient()
      if (run !== nextClientDetectionRun) return false
      if (!folder) {
        set({ nextClientInstallStatus: 'waiting' })
        return false
      }
      set({ folderPath: folder })
      const settings = await get().save()
      if (run !== nextClientDetectionRun) return false
      // Saving can prepare a managed copy in a different folder.
      if (!verifiedNextClient(settings)) {
        throw new Error(
          get().error ?? translate(useLanguageStore.getState().language, 'nextInstall.failed')
        )
      }
      set({ nextClientInstallStatus: 'ready', nextClientInstallError: null })
      return true
    } catch (error) {
      if (run === nextClientDetectionRun)
        set({ nextClientInstallStatus: 'error', nextClientInstallError: message(error) })
      return false
    }
  },

  cancelNextClientDetection: () => {
    const status = get().nextClientInstallStatus
    nextClientDetectionRun += 1
    if (['checking_source', 'downloading', 'extracting', 'launching'].includes(status)) {
      void window.api.gameSettings.cancelNextClientInstall()
    }
    if (status !== 'ready') {
      set({ nextClientInstallStatus: 'idle' })
    }
  },

  promptToConfigureForMatch: () => {
    settingsRevision += 1
    set({
      status: 'idle',
      folderPath: '',
      savedPath: null,
      error: null,
      requiresGameSetup: !isWebRuntime(),
      notice: 'Set up your Counter-Strike 1.6 folder before reconnecting to the match.'
    })
  }
}))
