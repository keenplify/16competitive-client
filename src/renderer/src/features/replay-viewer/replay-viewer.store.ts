import type { LiveGame } from '../../../../shared/live-watch'
import { create } from 'zustand'
import { useClassicMode } from '../settings/classic-mode.store'
import {
  classicReplayFile,
  demoNetProtocol,
  replayGameOfProtocol,
  type ReplayGame
} from '../../../../shared/replay-viewer'
import { toast, type Id } from 'react-toastify'
import {
  HighlightReel,
  ReelPlayer,
  ReplaySession,
  TimelineView,
  chainGameFiles,
  findReelPlayer,
  reelRoster,
  parseServerHudLog,
  type ReelPlayerState,
  type ReelRosterPlayer,
  type ReelCamera
} from 'hlviewer.js/reel'

/** The cameras in the order their keys 1–3 and the V key go through them. */
export const REPLAY_CAMERAS: readonly ReelCamera[] = ['first', 'third', 'free']
import {
  translate,
  useLanguageStore,
  type SupportedLanguageCode,
  type TranslationKey
} from '../i18n/i18n'
import { useAuthStore } from '../auth/auth.store'
import { useLiveGamesStore } from '../live-games/live-games.store'
import { reelText } from './reel-text'
import { endCardBrand } from './end-card-logo'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { hostedCommunityBrand } from '../partner-branding/partner-identity'

/** Picture size of the viewer and of exported video: 720p keeps low-end PCs smooth. */
const WIDTH = 1280
const HEIGHT = 720

export type ReplayViewerStatus = 'closed' | 'demo' | 'map' | 'ready' | 'failed' | 'unsupported'

/** How far behind the newest playable moment a live match starts, so playback rarely has to wait. */
const LIVE_START_BACK = 20
/** How often a live match asks for more. */
const LIVE_POLL_MS = 5000

interface LiveFeed {
  game: LiveGame
  session: ReplaySession
  /** The recording file being read; the recorder starts another when it reconnects. */
  file: string
  hud: string
  hudBytes: number
  decoder: TextDecoder
  final: boolean
  /** How far the recording may be read right now, in bytes. */
  available: number
  /** True until the first time everything on offer has been loaded. */
  catchingUp: boolean
  delaySeconds: number
  timer: number
}
let liveFeed: LiveFeed | null = null
const stopLive = (): void => {
  if (liveFeed) window.clearTimeout(liveFeed.timer)
  liveFeed = null
}

/**
 * Asks for everything new in a live match's recording and money log.
 * 'grew' when more of the match became playable, 'ended' once the service has
 * no more of it, 'restart' when the recorder moved to another file.
 */
/** The community the player is in, as the app names itself there. */
const partnerName = (): string | null => {
  const branding = usePartnerBrandingStore.getState().branding
  return (
    (branding?.communityName ?? branding?.appName ?? hostedCommunityBrand()?.name)?.trim() || null
  )
}

async function pullLive(feed: LiveFeed): Promise<'grew' | 'idle' | 'ended' | 'restart'> {
  const api = window.api.liveWatch
  // One piece at a time, so the track shows the match filling in while a long one loads.
  let grew = false
  const part = await api.part(feed.game, 'demo', feed.session.byteLength)
  if (liveFeed !== feed) return 'idle'
  if (!part) return 'ended'
  if (part.file && feed.file && part.file !== feed.file) return 'restart'
  if (part.file) feed.file = part.file
  if (part.bytes.byteLength > 0 && feed.session.append(new Uint8Array(part.bytes))) grew = true
  feed.available = Math.max(part.available, feed.session.byteLength)
  feed.final = part.final && feed.session.byteLength >= part.available
  // More is waiting: the money log can wait until the recording has caught up.
  if (liveBehind(feed)) return grew ? 'grew' : 'idle'
  // Money and armor; the match plays without them.
  for (;;) {
    const part = await api.part(feed.game, 'hud', feed.hudBytes).catch(() => null)
    if (liveFeed !== feed || !part || part.bytes.byteLength === 0) break
    feed.hud += feed.decoder.decode(part.bytes, { stream: true })
    feed.hudBytes += part.bytes.byteLength
    if (feed.hudBytes >= part.available) break
  }
  return grew ? 'grew' : feed.final ? 'ended' : 'idle'
}

const liveBehind = (feed: LiveFeed): boolean => feed.session.byteLength < feed.available

/**
 * Seconds of the match that exist but are not loaded: what is still
 * downloading, by the recording's size so far, and the minutes every viewer
 * is kept behind the players.
 */
const livePending = (feed: LiveFeed): number => {
  const loaded = feed.session.byteLength
  const downloading =
    loaded > 0 ? (feed.session.length * Math.max(0, feed.available - loaded)) / loaded : 0
  return downloading + (feed.final ? 0 : feed.delaySeconds)
}

/** Whole rows of the money log so far; the last one may still be arriving. */
const liveHudRows = (feed: LiveFeed): ReturnType<typeof parseServerHudLog> =>
  parseServerHudLog(feed.hud.slice(0, feed.hud.lastIndexOf('\n') + 1))

interface ReplayViewerState {
  matchId: string | null
  /** Set while a match in progress is on screen; null for a finished replay. */
  live: { game: LiveGame; delaySeconds: number; ended: boolean } | null
  /** Whether the viewer is a small window in a corner instead of the whole screen. */
  pip: boolean
  setPip: (pip: boolean) => void
  /** Opens a match in progress, some minutes behind, and keeps it growing. */
  openLive: (game: LiveGame, delaySeconds: number) => Promise<void>
  /** Jumps to the newest moment a live match can show. */
  goLive: () => void
  /** The anti-cheat recording on screen when an administrator opened one, else null. */
  recordingId: string | null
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
  /** Seconds the running export still needs, once it can tell. */
  exportLeft: number | null
  /** Seconds of work per second of video, measured on this device's last export. */
  exportRate: number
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
   * `recordingId` opens an administrator's anti-cheat recording of that match
   * instead of the player's own replay, and `reports` flags the rounds
   * players reported on its timeline.
   */
  open: (
    matchId: string,
    names?: readonly string[],
    recordingId?: string,
    reports?: readonly ReplayReportFlag[]
  ) => Promise<void>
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
/** The second of the match the player list was last read at. */
let rosterSecond: number | null = null
// The downloaded replay, kept so following another player does not download it again.
let loaded: {
  demo: ArrayBuffer
  hud: string | null
  names: readonly string[]
  /** The growing session of a match in progress, in place of a finished file. */
  live?: ReplaySession
} | null = null
/** Who the open replay should follow; kept so a retry after a failed download asks the same. */
let wanted: readonly string[] = []

/** A round of the open match that a player reported, shown as a flag on the timeline. */
export interface ReplayReportFlag {
  /** The round as players count it; 0 when the report named none. */
  round: number
  player: string
  reason: string
}
let flags: readonly ReplayReportFlag[] = []

/** The reel's timeline with a flag at the start of every reported round. */
function timelineWithFlags(
  source: HighlightReel,
  language: SupportedLanguageCode
): ReturnType<HighlightReel['timeline']> {
  const data = source.timeline()
  for (const flag of flags) {
    const round = data.rounds.find((candidate) => candidate.label === flag.round)
    if (!round) continue
    data.markers.push({
      time: round.start,
      kind: 'report',
      text: translate(language, 'replay.reportMarker', {
        round: flag.round,
        player: flag.player,
        reason: flag.reason
      })
    })
  }
  return data
}

export const replayViewerParts = (): {
  reel: HighlightReel | null
  player: ReelPlayer | null
  timeline: TimelineView | null
} => ({ reel, player, timeline })

const release = (): void => {
  stopLive()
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

/** Minutes and seconds, such as 1:05. */
export const formatClock = (seconds: number): string => {
  const whole = Math.max(0, Math.round(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

const toastOptions = { style: { borderRadius: 0 } }

const LABELS_KEY = '16c-replay-labels'
const SPECTATOR_KEY = '16c-replay-spectator'
const EXPORT_RATE_KEY = '16c-replay-export-rate'
/** Before the first export on a device: a guess that suits a mid-range PC. */
const DEFAULT_EXPORT_RATE = 0.3
const readExportRate = (): number => {
  try {
    const stored = Number(localStorage.getItem(EXPORT_RATE_KEY))
    return Number.isFinite(stored) && stored > 0.01 && stored < 50 ? stored : DEFAULT_EXPORT_RATE
  } catch {
    return DEFAULT_EXPORT_RATE
  }
}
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
      // Without an account the skin list is empty or refused.
      if (Object.keys(map).length === 0) throw new Error('No skin list')
      return map
    })
    // The service's public list then says which model goes with which.
    .catch(() => window.api.replayViewer.viewModels?.() ?? {})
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
  const liveMode = useReplayViewerStore.getState().live?.game.mode
  const game: ReplayGame = loaded.live
    ? liveMode?.startsWith('cs13')
      ? 'cs13'
      : 'cs16'
    : replayGameOfProtocol(demoNetProtocol(new Uint8Array(demo, 0, Math.min(544, demo.byteLength))))
  const viewModels = await skinViewModels()
  // The weapon is held in the hand the account plays with (cl_righthand).
  const cvars = await window.api.gameSettings.getCvars().catch(() => ({}) as Record<string, number>)
  if (run !== loadRun) return false
  // Classic Mode is a CS 1.6 setting; it draws every skin with the original model.
  const classic = game === 'cs16' && useClassicMode.getState().enabled
  const gameFile = chainGameFiles(
    (path) => api.localGameFile(path, game),
    (path) => api.serverGameFile(path, game)
  )
  const created = await HighlightReel.create({
    ...(loaded.live ? { live: loaded.live } : { demo }),
    player: playerRef ?? undefined,
    pickPlayer: (roster) => findReelPlayer(roster, names),
    // The export names the player's community or the game the replay came from.
    watermark: partnerName() ?? (game === 'cs13' ? '1.3 Competitive' : '1.6 Competitive'),
    // The player's own game folder first, then the service for what it lacks.
    // A CS 1.3 recording is drawn with CS 1.3 files, a CS 1.6 one with CS 1.6 files.
    files: async (path) => {
      const stock = classic ? classicReplayFile(path) : null
      return (stock && (await gameFile(stock))) || gameFile(path)
    },
    // Which first-person model belongs to each skin a player holds.
    viewModels,
    rightHanded: cvars.cl_righthand !== 0,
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
  rosterSecond = null
  player = new ReelPlayer(created, (playback) => {
    if (run !== loadRun) return
    set({ playback })
    syncPlayers(created, playback.demoTime, set)
    // The marker on the timeline follows the frame on screen.
    timeline?.setPosition(playback.demoTime)
  })
  const current = player
  timeline = new TimelineView(
    timelineWithFlags(created, language),
    // A click on the part of a live match not loaded yet goes to its newest loaded moment.
    (demoTime) => current.seekMatch(Math.min(demoTime, created.matchLength)),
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

/**
 * Keeps the player list on the sides of the moment on screen: teams switch at
 * halftime, and in a live match people join. Asked again once per second of
 * the match, since the picture moves many times a second.
 */
const syncPlayers = (source: HighlightReel, demoTime: number, set: SetState): void => {
  const second = Math.floor(demoTime)
  if (second === rosterSecond) return
  rosterSecond = second
  const players = source.roster
  const key = (list: readonly ReelRosterPlayer[]): string =>
    list.map((entry) => `${entry.ref}:${entry.team}:${entry.name}`).join('\n')
  set((state) =>
    state.playerRef === source.player && key(state.players) === key(players)
      ? state
      : { players, playerRef: source.player }
  )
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

/**
 * What the viewer is showing, for an issue report sent while it is open: which
 * demo, who is followed, where playback is and every setting. Null when closed.
 */
export function replayReportState(): Record<string, unknown> | null {
  const state = useReplayViewerStore.getState()
  if (state.status === 'closed') return null
  return {
    matchId: state.matchId,
    recordingId: state.recordingId,
    status: state.status,
    errorKey: state.errorKey,
    demoProtocol: loaded ? demoNetProtocol(new Uint8Array(loaded.demo)) : null,
    demoBytes: loaded?.demo.byteLength ?? null,
    hasHudLog: loaded ? loaded.hud !== null : null,
    followed: state.playerName,
    followedRef: state.playerRef,
    asked: wanted,
    camera: state.camera,
    spectatorHud: state.spectator,
    titles: state.labels,
    highlights: state.clipCount,
    missingMap: state.missingMap,
    exporting: state.exporting,
    reportedRounds: flags.map((flag) => flag.round),
    // Playing or paused, reel and match time, length, volume and the marked section.
    playback: state.playback,
    fullscreen: Boolean(document.fullscreenElement)
  }
}

export const useReplayViewerStore = create<ReplayViewerState>((set, get) => ({
  matchId: null,
  recordingId: null,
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
  exportLeft: null,
  exportRate: readExportRate(),
  canOpenInGame: false,
  version: 0,

  live: null,
  pip: false,
  setPip: (pip) => set({ pip }),
  goLive: () => {
    if (!player || !reel) return
    player.seekMatch(Math.max(0, reel.matchLength - LIVE_START_BACK))
    if (!player.state.playing) void player.play()
  },
  openLive: async (game, delaySeconds) => {
    const run = ++loadRun
    release()
    const language = useLanguageStore.getState().language
    set({
      matchId: game.id,
      recordingId: null,
      live: { game, delaySeconds, ended: false },
      pip: false,
      status: 'demo',
      errorKey: null,
      playback: null,
      playerName: '',
      players: [],
      playerRef: null,
      clipCount: 0,
      missingMap: null,
      exporting: null,
      canOpenInGame: false
    })
    loaded = null
    wanted = []
    flags = []
    const pending: Id = toast.loading(translate(language, 'live.connecting'), {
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
    const feed: LiveFeed = {
      game,
      session: ReplaySession.live(),
      file: '',
      hud: '',
      hudBytes: 0,
      decoder: new TextDecoder(),
      final: false,
      available: 0,
      catchingUp: true,
      delaySeconds,
      timer: 0
    }
    liveFeed = feed
    const wait = (ms: number): Promise<void> => new Promise((done) => window.setTimeout(done, ms))
    try {
      // Enough of the match to draw: its map, its players and a little play.
      const deadline = Date.now() + 90_000
      for (;;) {
        const result = await pullLive(feed)
        if (run !== loadRun || liveFeed !== feed) return toast.dismiss(pending)
        if (result === 'restart') {
          toast.dismiss(pending)
          return void get().openLive(game, delaySeconds)
        }
        const playable =
          feed.session.mapName !== '' &&
          feed.session.length >= LIVE_START_BACK &&
          reelRoster(feed.session.matchEvents).length > 0
        if (playable) break
        if (result === 'ended' || Date.now() > deadline) throw new Error('LIVE_WATCH_UNAVAILABLE')
        if (result === 'idle' && !liveBehind(feed)) await wait(LIVE_POLL_MS)
      }
      loaded = { demo: new ArrayBuffer(0), hud: feed.hud || null, names: [], live: feed.session }
      if (!(await show(run, null, set))) return toast.dismiss(pending)
      settle('success', 'live.watching')
      timeline?.setPending(livePending(feed))
      get().goLive()
    } catch (error) {
      if (run !== loadRun) return toast.dismiss(pending)
      console.warn('[ReplayViewer] Could not open the live match', error)
      stopLive()
      set({ status: 'failed', errorKey: 'live.unavailable' })
      return settle('error', 'live.unavailable')
    }
    // Keep it growing: more rounds on the track, and playback that was waiting goes on.
    const tick = async (): Promise<void> => {
      if (liveFeed !== feed || run !== loadRun) return
      const result = await pullLive(feed).catch(() => 'idle' as const)
      if (liveFeed !== feed || run !== loadRun) return
      if (result === 'restart') return void get().openLive(game, delaySeconds)
      if (result === 'grew' && reel && player) {
        reel.refresh(liveHudRows(feed))
        timeline?.setData(timelineWithFlags(reel, useLanguageStore.getState().language))
        set({ players: reel.roster, playerRef: reel.player })
        player.grew()
      }
      timeline?.setPending(livePending(feed))
      // A long match loads in pieces: once it is all here, go to the newest moment.
      if (feed.catchingUp && !liveBehind(feed)) {
        feed.catchingUp = false
        if (result !== 'ended') get().goLive()
      }
      if (result === 'ended') {
        feed.final = true
        timeline?.setPending(0)
        set((state) => ({ live: state.live && { ...state.live, ended: true } }))
        // Nothing more will come: playback that was waiting stops there.
        if (player?.state.waiting) player.pause()
        return
      }
      feed.timer = window.setTimeout(() => void tick(), liveBehind(feed) ? 0 : LIVE_POLL_MS)
    }
    feed.timer = window.setTimeout(() => void tick(), liveBehind(feed) ? 0 : LIVE_POLL_MS)
  },

  open: async (matchId, names = [], recordingId, reports = []) => {
    const run = ++loadRun
    release()
    const language = useLanguageStore.getState().language
    set({
      live: null,
      pip: false,
      matchId,
      recordingId: recordingId ?? null,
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
    wanted = names
    flags = reports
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
      const admin = recordingId ? window.api.adminDemos : undefined
      if (recordingId && !admin) throw new Error('MATCH_DEMO_ACCESS_FAILED')
      const { demo, hud } = admin
        ? await admin.replay(recordingId!)
        : await window.api.replayViewer.demo(matchId)
      if (run !== loadRun) return toast.dismiss(pending)
      loaded = { demo, hud, names }
      // The replay is on this device now; its Watch button outlives the service's copy.
      if (!admin) void get().loadSaved(useAuthStore.getState().session?.player.id ?? null)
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
        syncPlayers(current, playback.demoTime, set)
        // The marker on the timeline follows the frame on screen.
        timeline?.setPosition(playback.demoTime)
      })
      player = next
      timeline = new TimelineView(
        timelineWithFlags(current, language),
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
    const { matchId, recordingId } = get()
    if (matchId) void get().open(matchId, wanted, recordingId ?? undefined, flags)
  },

  close: () => {
    loadRun++
    release()
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    loaded = null
    // Back to the list: a match that ended while it was watched is there at once.
    if (useLiveGamesStore.getState().status !== 'idle') void useLiveGamesStore.getState().refresh()
    set({
      matchId: null,
      recordingId: null,
      live: null,
      pip: false,
      status: 'closed',
      playback: null,
      exporting: null
    })
  },

  exportVideo: async () => {
    if (!player || get().exporting !== null) return
    const current = player
    const language = useLanguageStore.getState().language
    const name = (reel?.playerName ?? 'replay').replace(/[^\w-]+/g, '_')
    const section = current.state.section
    set({ exporting: 0, exportLeft: null })
    // Keeps the launcher window at full speed while it is covered or minimized.
    void window.api.replayViewer.exporting(true).catch(() => undefined)
    const started = performance.now()
    const videoSeconds = section ? section.end - section.start : (reel?.duration ?? 0)
    try {
      // Progress arrives once per video frame. Redrawing the page that often
      // costs several times more than encoding the frame, so show whole percents.
      let shown = 0
      const blob = await current.exportMp4((fraction) => {
        const percent = Math.round(fraction * 100)
        if (percent === shown) return
        shown = percent
        // The time left, from how fast this export has gone so far.
        const elapsed = (performance.now() - started) / 1000
        const exportLeft = percent >= 2 ? (elapsed * (1 - fraction)) / fraction : null
        // The export button is the progress bar; a toast only reports the end.
        set({ exporting: fraction, exportLeft })
      })
      const sound = current.reel.exportedSound
      if (videoSeconds > 1) {
        const exportRate = (performance.now() - started) / 1000 / videoSeconds
        // For issue reports: how long the export took against the video's length.
        console.info('[ReplayViewer] Export finished', {
          videoSeconds: Math.round(videoSeconds),
          tookSeconds: Math.round((performance.now() - started) / 1000),
          sound,
          hidden: document.visibilityState === 'hidden'
        })
        set({ exportRate })
        try {
          localStorage.setItem(EXPORT_RATE_KEY, exportRate.toFixed(3))
        } catch {
          // The estimate falls back to the default next time.
        }
      }
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = section ? `${name}-section.mp4` : `highlights-${name}.mp4`
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
      // The library could not make the sound: say so instead of leaving a silent video to be found later.
      if (sound === 'failed')
        toast.warn(translate(language, 'replay.exportedSilent'), {
          ...toastOptions,
          autoClose: 10000
        })
      else
        toast.success(translate(language, 'replay.exported'), { ...toastOptions, autoClose: 4000 })
    } catch (error) {
      console.warn('[ReplayViewer] Export failed', error)
      toast.error(translate(language, 'replay.exportFailed'), { ...toastOptions, autoClose: 10000 })
    } finally {
      void window.api.replayViewer.exporting(false).catch(() => undefined)
      if (player === current) set({ exporting: null, exportLeft: null })
    }
  }
}))
