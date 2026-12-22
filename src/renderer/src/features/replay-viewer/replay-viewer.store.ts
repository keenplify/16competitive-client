import { create } from 'zustand'
import { toast, type Id } from 'react-toastify'
import {
  HighlightReel,
  ReelPlayer,
  TimelineView,
  chainGameFiles,
  parseServerHudLog,
  type ReelPlayerState
} from 'hlviewer.js/reel'
import { translate, useLanguageStore, type TranslationKey } from '../i18n/i18n'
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
  clipCount: number
  missingMap: string | null
  /** Export progress from 0 to 1 while a video is being made. */
  exporting: number | null
  canOpenInGame: boolean
  /** Bumped when a new reel is ready, so the view remounts its canvas and timeline. */
  version: number
  open: (matchId: string) => Promise<void>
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

export const useReplayViewerStore = create<ReplayViewerState>((set, get) => ({
  matchId: null,
  status: 'closed',
  errorKey: null,
  playback: null,
  playerName: '',
  clipCount: 0,
  missingMap: null,
  exporting: null,
  canOpenInGame: false,
  version: 0,

  open: async (matchId) => {
    const run = ++loadRun
    release()
    const language = useLanguageStore.getState().language
    set({
      matchId,
      status: 'demo',
      errorKey: null,
      playback: null,
      playerName: '',
      clipCount: 0,
      missingMap: null,
      exporting: null
    })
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
      const brand = endCardBrand()
      const { demo, hud } = await window.api.replayViewer.demo(matchId)
      if (run !== loadRun) return toast.dismiss(pending)
      set({ status: 'map' })
      const api = window.api.replayViewer
      const created = await HighlightReel.create({
        demo,
        // The player's own game folder first, then the service for what it lacks.
        files: chainGameFiles(api.localGameFile, api.serverGameFile),
        width: WIDTH,
        height: HEIGHT,
        text: reelText(language),
        // Money and armor from the match server; older matches have none.
        serverHud: hud ? parseServerHudLog(hud) : undefined
      })
      if (run !== loadRun) {
        created.dispose()
        return toast.dismiss(pending)
      }
      // The closing card: the community's or the service's logo over the player's name.
      created.setEndCard({ ...(await brand), name: created.playerName })
      reel = created
      player = new ReelPlayer(created, (playback) => {
        if (run === loadRun) set({ playback })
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
        clipCount: created.clips.length,
        missingMap: created.missingMap,
        version: state.version + 1
      }))
      await current.draw()
      settle('success', 'replay.title')
    } catch (error) {
      if (run !== loadRun) return toast.dismiss(pending)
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
  },

  retry: () => {
    const matchId = get().matchId
    if (matchId) void get().open(matchId)
  },

  close: () => {
    loadRun++
    release()
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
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
