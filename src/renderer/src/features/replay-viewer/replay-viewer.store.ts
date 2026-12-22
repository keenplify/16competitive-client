import { create } from 'zustand'
import { toast, type Id } from 'react-toastify'
import {
  HighlightReel,
  ReelPlayer,
  TimelineView,
  chainGameFiles,
  findReelPlayer,
  parseServerHudLog,
  type ReelPlayerState,
  type ReelRosterPlayer,
  type ReelCamera
} from 'hlviewer.js/reel'

/** The cameras in the order their keys 1–3 and the V key go through them. */
export const REPLAY_CAMERAS: readonly ReelCamera[] = ['first', 'third', 'free']
import { translate, useLanguageStore, type TranslationKey } from '../i18n/i18n'
import { useAuthStore } from '../auth/auth.store'
import { reelText } from './reel-text'
import { endCardBrand } from './end-card-logo'

/** Picture size of the viewer and of exported video: 720p keeps low-end PCs smooth. */
const WIDTH = 1280
const HEIGHT = 720

export type ReplayViewerStatus = 'closed' | 'demo' | 'map' | 'ready' | 'failed' | 'unsupported'

interface ReplayViewerState {
  matchId: string | null
  status: ReplayViewerStatus
  /** Error text key while failed. */
  errorKey: TranslationKey | null
  playback: ReelPlayerState | null
  playerName: string
  /** Everyone in the replay who can be followed, and who is. */
  players: ReelRosterPlayer[]
  playerRef: string | null
  clipCount: number
  missingMap: string | null
  /** Export progress from 0 to 1 while a video is being made. */
  exporting: number | null
  canOpenInGame: boolean
  /**
   * Matches whose replay is saved on this device for account `savedFor`; these
   * still open after the service deleted its copy.
   */
  savedMatchIds: string[]
  savedFor: string | null
  loadSaved: (accountId: string | null) => Promise<void>
  /**
   * Whether the picture and exported video carry the clip title card and the
   * corner text (player, clip and watermark). The player's choice is kept.
   */
  labels: boolean
  setLabels: (labels: boolean) => void
  /** Where the camera sits: the player's eyes, behind the player, or flying free. */
  camera: ReelCamera
  setCamera: (camera: ReelCamera) => void
  /** Whether the observer's HUD (score, radar, both teams) is on; kept between replays. */
  spectator: boolean
  setSpectator: (spectator: boolean) => void
  /** Bumped when a new reel is ready, so the view remounts its canvas and timeline. */
  version: number
  /**
   * Opens a match's replay. `names` are the account names of who the viewer
   * should follow, most wanted first: the profile it was opened from, then
   * the signed-in player. Without a match it follows the match MVP.
   */
  open: (matchId: string, names?: readonly string[]) => Promise<void>
  /** Shows the same replay from another player's eyes. */
  follow: (playerRef: string) => Promise<void>
  retry: () => void
  close: () => void
  exportVideo: () => Promise<void>
}

// The reel, its player and its timeline hold canvases, audio and WebGL, which
// do not belong in React state.
let reel: HighlightReel | null = null
let player: ReelPlayer | null = null
let timeline: TimelineView | null = null
let loadRun = 0
// The downloaded replay, kept so following another player does not download it again.
let loaded: { demo: ArrayBuffer; hud: string | null; names: readonly string[] } | null = null

export const replayViewerParts = (): {
  reel: HighlightReel | null
  player: ReelPlayer | null
  timeline: TimelineView | null
} => ({ reel, player, timeline })

const release = (): void => {
  player?.dispose()
  reel?.dispose()
  player = null
  reel = null
  timeline = null
}

const errorKey = (message: string): TranslationKey =>
  message.includes('MATCH_DEMO_BUSY')
    ? 'demo.busy'
    : message.includes('MATCH_DEMO_UNAVAILABLE')
      ? 'demo.unavailable'
      : 'replay.failed'

const toastOptions = { style: { borderRadius: 0 } }

const LABELS_KEY = '16c-replay-labels'
const SPECTATOR_KEY = '16c-replay-spectator'
const readFlag = (key: string, fallback: boolean): boolean => {
  try {
    const stored = localStorage.getItem(key)
    return stored === null ? fallback : stored === '1'
  } catch {
    return fallback
  }
}
const readLabels = (): boolean => {
  try {
    return localStorage.getItem(LABELS_KEY) !== '0'
  } catch {
    return true
  }
}

type SetState = (
  partial: Partial<ReplayViewerState> | ((state: ReplayViewerState) => Partial<ReplayViewerState>)
) => void
type Settle = (type: 'success' | 'error' | 'info', key: TranslationKey) => void

/**
 * Each skin's first-person model by its third-person model, from the skin
 * catalog: the two live in differently named folders, so the replay cannot
 * tell. Asked for once; without it the viewer shows the stock gun instead.
 */
let skinViewModelsRequest: Promise<Record<string, string>> | null = null
const skinViewModels = (): Promise<Record<string, string>> => {
  skinViewModelsRequest ??= window.api.skins
    .list()
    .then((skins) => {
      const map: Record<string, string> = {}
      for (const skin of skins) {
        if (skin.playerModelPath && skin.viewModelPath)
          map[skin.playerModelPath] = skin.viewModelPath
      }
      return map
    })
    .catch(() => {
      skinViewModelsRequest = null
      return {}
    })
  return skinViewModelsRequest
}

/**
 * Builds the reel for the downloaded replay and shows it. `playerRef` names
 * who to follow; without it the reel follows the first of the wanted account
 * names found in the replay, or else the match MVP. False when the viewer was
 * closed or moved on meanwhile.
 */
const show = async (run: number, playerRef: string | null, set: SetState): Promise<boolean> => {
  if (!loaded) return false
  const { demo, hud, names } = loaded
  const language = useLanguageStore.getState().language
  set({ status: 'map' })
  const brand = endCardBrand()
  const api = window.api.replayViewer
  const viewModels = await skinViewModels()
  if (run !== loadRun) return false
  const created = await HighlightReel.create({
    demo,
    player: playerRef ?? undefined,
    pickPlayer: (roster) => findReelPlayer(roster, names),
    // The player's own game folder first, then the service for what it lacks.
    files: chainGameFiles(api.localGameFile, api.serverGameFile),
    // Which first-person model belongs to each skin a player holds.
    viewModels,
    width: WIDTH,
    height: HEIGHT,
    text: reelText(language),
    // Money and armor from the match server; older matches have none.
    serverHud: hud ? parseServerHudLog(hud) : undefined
  })
  if (run !== loadRun) {
    created.dispose()
    return false
  }
  // The closing card: the community's or the service's logo over the player's name.
  created.setEndCard({ ...(await brand), name: created.playerName })
  created.labels = useReplayViewerStore.getState().labels
  created.camera = useReplayViewerStore.getState().camera
  created.spectator = useReplayViewerStore.getState().spectator
  reel = created
  player = new ReelPlayer(created, (playback) => {
    if (run !== loadRun) return
    set({ playback })
    // The marker on the timeline follows the frame on screen.
    timeline?.setPosition(playback.demoTime)
  })
  const current = player
  timeline = new TimelineView(
    created.timeline(),
    (demoTime) => current.seekMatch(demoTime),
    (section) => current.setSection(section),
    created.killIcons,
    reelText(language)
  )
  set((state) => ({
    status: 'ready',
    playerName: created.playerName,
    players: created.roster,
    playerRef: created.player,
    clipCount: created.clips.length,
    missingMap: created.missingMap,
    version: state.version + 1
  }))
  await current.draw()
  return true
}

const fail = (error: unknown, set: SetState, settle: Settle): void => {
  const message = error instanceof Error ? error.message : String(error)
  console.warn('[ReplayViewer] Could not load the replay', error)
  if (message.includes('MATCH_DEMO_VIEWER_UNSUPPORTED')) {
    set({ status: 'unsupported' })
    settle('info', 'replay.unsupported')
    return
  }
  const key = errorKey(message)
  set({ status: 'failed', errorKey: key })
  settle('error', key)
}

export const useReplayViewerStore = create<ReplayViewerState>((set, get) => ({
  matchId: null,
  status: 'closed',
  errorKey: null,
  playback: null,
  playerName: '',
  labels: readLabels(),
  camera: 'first',
  setCamera: (camera) => {
    set({ camera })
    if (reel) reel.camera = camera
    void player?.draw()
  },
  spectator: readFlag(SPECTATOR_KEY, false),
  setSpectator: (spectator) => {
    try {
      localStorage.setItem(SPECTATOR_KEY, spectator ? '1' : '0')
    } catch {
      // The choice then lasts for this session only.
    }
    set({ spectator })
    if (reel) reel.spectator = spectator
    void player?.draw()
  },
  setLabels: (labels) => {
    try {
      localStorage.setItem(LABELS_KEY, labels ? '1' : '0')
    } catch {
      // The choice then lasts for this session only.
    }
    set({ labels })
    if (reel) reel.labels = labels
    // Show the change at once while paused; playback picks it up on its next frame.
    void player?.draw()
  },
  savedMatchIds: [],
  savedFor: null,
  loadSaved: async (accountId) => {
    set({ savedFor: accountId })
    const savedMatchIds = accountId
      ? await window.api.replayViewer.savedMatches().catch(() => [] as string[])
      : []
    if (get().savedFor === accountId) set({ savedMatchIds })
  },
  players: [],
  playerRef: null,
  clipCount: 0,
  missingMap: null,
  exporting: null,
  canOpenInGame: false,
  version: 0,

  open: async (matchId, names = []) => {
    const run = ++loadRun
    release()
    const language = useLanguageStore.getState().language
    set({
      matchId,
      status: 'demo',
      errorKey: null,
      playback: null,
      playerName: '',
      players: [],
      playerRef: null,
      clipCount: 0,
      missingMap: null,
      exporting: null
    })
    loaded = null
    void window.api.replayViewer
      .canOpenInGame()
      .then((value) => run === loadRun && set({ canOpenInGame: value }))
      .catch(() => undefined)
    const pending: Id = toast.loading(translate(language, 'demo.preparing'), {
      ...toastOptions,
      closeButton: false,
      closeOnClick: false
    })
    const settle = (type: 'success' | 'error' | 'info', key: TranslationKey): void => {
      toast.update(pending, {
        render: translate(language, key),
        type,
        isLoading: false,
        autoClose: type === 'success' ? 3000 : 8000,
        closeButton: true
      })
    }
    try {
      const { demo, hud } = await window.api.replayViewer.demo(matchId)
      if (run !== loadRun) return toast.dismiss(pending)
      loaded = { demo, hud, names }
      // The replay is on this device now; its Watch button outlives the service's copy.
      void get().loadSaved(useAuthStore.getState().session?.player.id ?? null)
      if (!(await show(run, null, set))) return toast.dismiss(pending)
      settle('success', 'replay.title')
    } catch (error) {
      if (run !== loadRun) return toast.dismiss(pending)
      fail(error, set, settle)
    }
  },

  follow: async (playerRef) => {
    const state = get()
    if (
      !loaded ||
      state.status !== 'ready' ||
      state.exporting !== null ||
      playerRef === state.playerRef
    )
      return
    // The same reel can turn to another player: the picture stays where it is
    // in the match, with the same camera, and only the highlights change.
    if (reel?.canFollow && player) {
      const language = useLanguageStore.getState().language
      const before = player.state
      const current = reel
      try {
        current.follow(playerRef)
      } catch (error) {
        console.warn('[ReplayViewer] Could not follow the player', error)
        toast.error(translate(language, 'replay.failed'), toastOptions)
        return
      }
      const brand = await endCardBrand()
      if (reel !== current) return
      current.setEndCard({ ...brand, name: current.playerName })
      const volume = before.volume
      player.dispose()
      const run = loadRun
      const next = new ReelPlayer(current, (playback) => {
        if (run !== loadRun) return
        set({ playback })
        // The marker on the timeline follows the frame on screen.
        timeline?.setPosition(playback.demoTime)
      })
      player = next
      timeline = new TimelineView(
        current.timeline(),
        (demoTime) => next.seekMatch(demoTime),
        (section) => next.setSection(section),
        current.killIcons,
        reelText(language)
      )
      next.setVolume(volume)
      next.seekMatch(before.demoTime)
      set((previous) => ({
        playerName: current.playerName,
        playerRef: current.player,
        clipCount: current.clips.length,
        version: previous.version + 1
      }))
      if (before.playing) void next.play()
      else await next.draw()
      toast.success(translate(language, 'replay.following', { name: current.playerName }), {
        ...toastOptions,
        autoClose: 2000
      })
      return
    }
    const run = ++loadRun
    release()
    const language = useLanguageStore.getState().language
    set({ status: 'map', playback: null, playerRef })
    const pending: Id = toast.loading(translate(language, 'replay.loadingMap'), {
      ...toastOptions,
      closeButton: false,
      closeOnClick: false
    })
    const settle = (
      type: 'success' | 'error' | 'info',
      key: TranslationKey,
      values?: Record<string, string>
    ): void => {
      toast.update(pending, {
        render: translate(language, key, values),
        type,
        isLoading: false,
        autoClose: type === 'success' ? 3000 : 8000,
        closeButton: true
      })
    }
    try {
      if (!(await show(run, playerRef, set))) return toast.dismiss(pending)
      settle('success', 'replay.following', { name: get().playerName })
    } catch (error) {
      if (run !== loadRun) return toast.dismiss(pending)
      fail(error, set, settle)
    }
  },

  retry: () => {
    const matchId = get().matchId
    if (matchId) void get().open(matchId)
  },

  close: () => {
    loadRun++
    release()
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    loaded = null
    set({ matchId: null, status: 'closed', playback: null, exporting: null })
  },

  exportVideo: async () => {
    if (!player || get().exporting !== null) return
    const current = player
    const language = useLanguageStore.getState().language
    const name = (reel?.playerName ?? 'replay').replace(/[^\w-]+/g, '_')
    const section = current.state.section
    const pending = toast.loading(translate(language, 'replay.exporting', { percent: 0 }), {
      ...toastOptions,
      closeButton: false,
      closeOnClick: false
    })
    set({ exporting: 0 })
    try {
      const blob = await current.exportMp4((fraction) => {
        set({ exporting: fraction })
        toast.update(pending, {
          render: translate(language, 'replay.exporting', { percent: Math.round(fraction * 100) })
        })
      })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = section ? `${name}-section.mp4` : `highlights-${name}.mp4`
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
      toast.update(pending, {
        render: translate(language, 'replay.exported'),
        type: 'success',
        isLoading: false,
        autoClose: 4000,
        closeButton: true
      })
    } catch (error) {
      console.warn('[ReplayViewer] Export failed', error)
      toast.update(pending, {
        render: translate(language, 'replay.exportFailed'),
        type: 'error',
        isLoading: false,
        autoClose: 10000,
        closeButton: true
      })
    } finally {
      if (player === current) set({ exporting: null })
    }
  }
}))
