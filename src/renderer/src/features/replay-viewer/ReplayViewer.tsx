import { useEffect, useRef, useState, type JSX } from 'react'
import {
  Clipboard,
  Captions,
  MonitorPlay,
  Clapperboard,
  Download,
  Gamepad2,
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X
} from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { Button } from '../../components/ui/Button'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { useLanguageStore, useTranslation } from '../i18n/i18n'
import { useMatchDemoStore } from '../profile/match-demo.store'
import { useAdminDemosStore } from '../admin-demos/admin-demos.store'
import { IssueReportForm } from '../issue-report/IssueReportForm'
import { useIssueReport } from '../issue-report/issue-report.store'
import reportLabels from '../../../../shared/issue-report-translations.json'
import type { ReelCamera } from 'hlviewer.js/reel'
import {
  REPLAY_CAMERAS,
  formatClock,
  replayViewerParts,
  useReplayViewerStore
} from './replay-viewer.store'

/** The player list's groups. CT and T are the game's own team names. */
const PLAYER_GROUPS = [
  { team: 'ct', label: 'CT' },
  { team: 'terrorist', label: 'T' },
  { team: null, label: '' }
] as const

/** Seconds an arrow key seeks. */
const SEEK_STEP = 5

const formatTime = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

const formatLength = (seconds: number): string =>
  seconds < 60 ? `${seconds.toFixed(1)} s` : formatTime(seconds)

/** A square icon button whose size never changes with its icon or label. */
function IconButton({
  label,
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }): JSX.Element {
  return (
    <Button
      variant="ghost"
      aria-label={label}
      title={label}
      className={twMerge('size-11 shrink-0 rounded-none p-0 text-white', className)}
      {...props}
    >
      {children}
    </Button>
  )
}

const CAMERA_LABELS = {
  first: 'replay.viewPlayer',
  third: 'replay.viewThird',
  free: 'replay.viewFree'
} as const satisfies Record<ReelCamera, string>

const FREE_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'ShiftLeft',
  'ShiftRight'
])

/**
 * The match replay drawn in the app: the followed player's highlights first,
 * then any moment of the match from the timeline, with MP4 export.
 */
export function ReplayViewer(): JSX.Element | null {
  const { t } = useTranslation()
  const state = useReplayViewerStore()
  const openInGame = useMatchDemoStore((store) => store.openInGame)
  const openRecordingInGame = useAdminDemosStore((store) => store.openInGame)
  const reportOpen = useIssueReport((store) => store.open)
  const language = useLanguageStore((store) => store.language)
  const stage = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const picture = useRef<HTMLDivElement>(null)
  const [fullscreen, setFullscreen] = useState(false)

  // Mount the reel's canvas and timeline whenever a new reel is ready.
  useEffect(() => {
    const { reel, timeline } = replayViewerParts()
    if (state.status !== 'ready' || !reel || !timeline) return
    const picture = stage.current
    const bar = track.current
    reel.canvas.className = 'block size-full object-contain'
    picture?.replaceChildren(reel.canvas)
    bar?.replaceChildren(timeline.element)
    return () => {
      picture?.replaceChildren()
      bar?.replaceChildren()
    }
  }, [state.status, state.version])

  useEffect(() => {
    const update = (): void => setFullscreen(document.fullscreenElement === frame.current)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])

  // Space pauses and resumes wherever the focus is: on the picture, on a
  // button or on the player list. Only a text field keeps its own space.
  useEffect(() => {
    const { player } = replayViewerParts()
    if (state.status !== 'ready' || !player || state.exporting !== null) return
    const typing = (target: EventTarget | null): boolean =>
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLInputElement && target.type !== 'range'))
    const plain = (event: globalThis.KeyboardEvent): boolean =>
      event.code === 'Space' &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !typing(event.target)
    const down = (event: globalThis.KeyboardEvent): void => {
      // 1–3 pick a camera, V goes to the next one and H switches the spectator HUD.
      const digit = /^Digit([1-3])$/.exec(event.code)
      const viewKey = digit || event.code === 'KeyV' || event.code === 'KeyH'
      if (viewKey && !event.altKey && !event.ctrlKey && !event.metaKey && !typing(event.target)) {
        event.preventDefault()
        if (event.repeat) return
        const store = useReplayViewerStore.getState()
        if (event.code === 'KeyH') store.setSpectator(!store.spectator)
        else {
          store.setCamera(
            digit
              ? REPLAY_CAMERAS[Number(digit[1]) - 1]
              : REPLAY_CAMERAS[(REPLAY_CAMERAS.indexOf(store.camera) + 1) % REPLAY_CAMERAS.length]
          )
        }
        return
      }
      // Arrows step and set the volume wherever the focus is; a list keeps its own arrows.
      const time = player.state.position.time
      const steps: Record<string, () => void> = {
        KeyK: () => player.toggle(),
        ArrowLeft: () => player.seek(time - SEEK_STEP),
        ArrowRight: () => player.seek(time + SEEK_STEP),
        ArrowUp: () => player.setVolume(player.state.volume + 0.1),
        ArrowDown: () => player.setVolume(player.state.volume - 0.1),
        KeyF: () => {
          if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
          else void frame.current?.requestFullscreen().catch(() => undefined)
        }
      }
      const step = steps[event.code]
      if (
        step &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !typing(event.target) &&
        !(event.target instanceof HTMLSelectElement) &&
        !(event.target instanceof HTMLInputElement)
      ) {
        event.preventDefault()
        if (event.repeat && !event.code.startsWith('Arrow')) return
        step()
        return
      }
      if (!plain(event)) return
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) player.toggle()
    }
    // A focused button would otherwise click itself when the key comes up.
    const up = (event: globalThis.KeyboardEvent): void => {
      if (plain(event)) event.preventDefault()
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up, true)
    }
  }, [state.status, state.version, state.exporting])

  // The free camera: W A S D along the view, Q and E down and up, Shift faster.
  useEffect(() => {
    const { reel, player } = replayViewerParts()
    if (
      state.status !== 'ready' ||
      state.camera !== 'free' ||
      !reel ||
      !player ||
      state.exporting !== null
    )
      return
    const held = new Set<string>()
    const typing = (target: EventTarget | null): boolean =>
      target instanceof HTMLElement &&
      Boolean(target.closest('input:not([type=range]), textarea, select'))
    const down = (event: globalThis.KeyboardEvent): void => {
      if (
        !FREE_KEYS.has(event.code) ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        typing(event.target)
      )
        return
      event.preventDefault()
      held.add(event.code)
    }
    const up = (event: globalThis.KeyboardEvent): void => void held.delete(event.code)
    const clear = (): void => held.clear()
    // While the picture holds the mouse, moving it turns the camera.
    const look = (event: MouseEvent): void => {
      if (!picture.current || document.pointerLockElement !== picture.current) return
      reel.moveFreeCamera({ yaw: event.movementX * 0.12, pitch: event.movementY * 0.12 })
      turned = true
    }
    let turned = false
    let frameId = 0
    let last = performance.now()
    let drawing = false
    const step = (now: number): void => {
      const seconds = Math.min((now - last) / 1000, 0.1)
      last = now
      const axis = (plus: string, minus: string): number =>
        Number(held.has(plus)) - Number(held.has(minus))
      const forward = axis('KeyW', 'KeyS')
      const right = axis('KeyD', 'KeyA')
      const rise = axis('KeyE', 'KeyQ')
      if (forward || right || rise || turned) {
        turned = false
        const distance = (held.has('ShiftLeft') || held.has('ShiftRight') ? 1200 : 450) * seconds
        reel.moveFreeCamera({
          forward: forward * distance,
          right: right * distance,
          up: rise * distance
        })
        // Playback draws by itself; a paused picture needs a frame.
        if (!player.state.playing && !drawing) {
          drawing = true
          void player.draw().finally(() => (drawing = false))
        }
      }
      frameId = requestAnimationFrame(step)
    }
    frameId = requestAnimationFrame(step)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', clear)
    document.addEventListener('mousemove', look)
    return () => {
      cancelAnimationFrame(frameId)
      document.removeEventListener('mousemove', look)
      if (picture.current && document.pointerLockElement === picture.current)
        document.exitPointerLock()
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', clear)
    }
  }, [state.status, state.version, state.camera, state.exporting])

  if (state.status === 'closed') return null
  const { player } = replayViewerParts()
  const playback = state.playback
  const ready = state.status === 'ready' && Boolean(player)
  const busy = state.exporting !== null
  const section = playback?.section ?? null
  // How long the export will take: measured while it runs, estimated before.
  const exportSeconds = section
    ? section.end - section.start
    : state.clipCount > 0
      ? (replayViewerParts().reel?.duration ?? 0)
      : 0
  const exportTime = busy
    ? state.exportLeft
    : ready && exportSeconds > 0
      ? Math.max(1, exportSeconds * state.exportRate)
      : null

  const toggleFullscreen = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void frame.current?.requestFullscreen().catch(() => undefined)
  }

  const loadingKey = state.status === 'demo' ? 'replay.loadingDemo' : 'replay.loadingMap'
  const hint = state.missingMap
    ? t('replay.mapMissing', { map: state.missingMap })
    : ready && state.camera === 'free'
      ? t('replay.freeHint')
      : ready && state.clipCount === 0
        ? t('replay.noHighlights')
        : t('replay.exportHint')

  return (
    <ModalDialog
      open
      fullScreen
      onClose={state.close}
      label={t('replay.title')}
      className="bg-black"
      contentClassName="flex h-full flex-col"
    >
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-white/10 px-4">
          <Clapperboard className="size-5 shrink-0 text-amber-300" aria-hidden />
          <h2 className="truncate text-base font-semibold">{t('replay.title')}</h2>
          {/* Always the same width, so the header does not move when the list fills. */}
          <select
            aria-label={t('replay.followPlayer')}
            title={t('replay.followPlayer')}
            className="h-9 w-64 shrink-0 rounded-none border border-white/20 bg-neutral-950 px-2 text-sm text-neutral-100 outline-none focus-visible:border-violet-400 focus-visible:ring-2 focus-visible:ring-violet-400/40 disabled:opacity-60"
            value={state.playerRef ?? ''}
            disabled={!ready || busy || state.players.length < 2}
            onChange={(event) => void state.follow(event.target.value)}
          >
            {state.players.length === 0 && <option value="">{state.playerName}</option>}
            {PLAYER_GROUPS.map(({ team, label }) => {
              const group = state.players
                .filter((entry) => entry.team === team)
                .sort((a, b) => Number(a.bot) - Number(b.bot))
              if (group.length === 0) return null
              const options = group.map((entry) => (
                <option key={entry.ref} value={entry.ref}>
                  {entry.name}
                </option>
              ))
              return label ? (
                <optgroup key={label} label={label}>
                  {options}
                </optgroup>
              ) : (
                options
              )
            })}
          </select>
          <select
            aria-label={t('replay.view')}
            title={t('replay.viewKeys')}
            className="h-9 w-40 shrink-0 rounded-none border border-white/20 bg-neutral-950 px-2 text-sm text-neutral-100 outline-none focus-visible:border-violet-400 focus-visible:ring-2 focus-visible:ring-violet-400/40 disabled:opacity-60"
            value={state.camera}
            disabled={!ready || busy}
            onChange={(event) => state.setCamera(event.target.value as ReelCamera)}
          >
            {REPLAY_CAMERAS.map((camera, index) => (
              <option key={camera} value={camera}>
                {`${index + 1} · ${t(CAMERA_LABELS[camera])}`}
              </option>
            ))}
          </select>
          <IconButton
            label={t(state.spectator ? 'replay.spectatorOff' : 'replay.spectatorOn')}
            aria-pressed={state.spectator}
            disabled={!ready || busy}
            className={state.spectator ? 'text-violet-300' : 'text-neutral-400'}
            onClick={() => state.setSpectator(!state.spectator)}
          >
            <MonitorPlay className="size-5" aria-hidden />
          </IconButton>
          <span className="min-w-0 flex-1" />
          {state.canOpenInGame && state.matchId && (
            <Button
              variant="secondary"
              className="w-44 shrink-0 gap-2 rounded-none"
              disabled={busy}
              onClick={() => {
                const matchId = state.matchId!
                const recordingId = state.recordingId
                state.close()
                void (recordingId ? openRecordingInGame(recordingId) : openInGame(matchId))
              }}
            >
              <Gamepad2 className="size-4" aria-hidden />
              {t('replay.openInGame')}
            </Button>
          )}
          <IconButton label={t('replay.close')} onClick={state.close}>
            <X className="size-5" aria-hidden />
          </IconButton>
        </header>

        <div ref={frame} className="flex min-h-0 flex-1 flex-col bg-black">
          <div className="relative flex min-h-0 flex-1 items-center justify-center p-2">
            {/* The picture keeps a 16:9 box from the start, so nothing moves when it arrives. */}
            <div
              className="relative aspect-video max-h-full w-full max-w-[calc((100dvh-14rem)*16/9)] bg-neutral-950"
              ref={picture}
              onClick={(event) => {
                // A click on a player's row of the spectator HUD watches that player.
                const { reel } = replayViewerParts()
                const canvas = reel?.canvas
                if (
                  ready &&
                  !busy &&
                  reel &&
                  canvas &&
                  state.spectator &&
                  document.pointerLockElement !== event.currentTarget
                ) {
                  const box = canvas.getBoundingClientRect()
                  // The canvas is letterboxed inside its box (object-contain).
                  const scale = Math.min(box.width / canvas.width, box.height / canvas.height)
                  const x =
                    (event.clientX - box.left - (box.width - canvas.width * scale) / 2) / scale
                  const y =
                    (event.clientY - box.top - (box.height - canvas.height * scale) / 2) / scale
                  const clicked = reel.playerAt(x, y)
                  if (clicked) return void state.follow(clicked)
                }
                // In the free camera a click takes the mouse for looking around
                // (Esc gives it back); in the other cameras it pauses.
                if (state.camera !== 'free') return player?.toggle()
                if (ready && !busy && document.pointerLockElement !== event.currentTarget) {
                  void Promise.resolve(event.currentTarget.requestPointerLock()).catch(
                    () => undefined
                  )
                }
              }}
              onDoubleClick={toggleFullscreen}
            >
              <div ref={stage} className="absolute inset-0" />
              {state.status !== 'ready' && (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center"
                  role="status"
                >
                  {state.status === 'demo' || state.status === 'map' ? (
                    <>
                      <LoaderCircle className="size-8 animate-spin text-amber-300" aria-hidden />
                      <p className="text-sm text-neutral-300">{t(loadingKey)}</p>
                    </>
                  ) : (
                    <>
                      <p className="max-w-lg text-sm text-neutral-200">
                        {t(
                          state.status === 'unsupported'
                            ? 'replay.unsupported'
                            : (state.errorKey ?? 'replay.failed')
                        )}
                      </p>
                      {state.status === 'failed' && (
                        <Button
                          variant="secondary"
                          className="w-40 gap-2 rounded-none"
                          onClick={(event) => {
                            event.stopPropagation()
                            state.retry()
                          }}
                        >
                          <RotateCcw className="size-4" aria-hidden />
                          {t('replay.retry')}
                        </Button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="shrink-0 border-t border-white/10 px-4 pb-3 pt-2">
            {/* The timeline's own height, reserved before it mounts. */}
            <div ref={track} className="h-[46px]" />
            <div className="mt-2 flex items-center gap-2">
              <IconButton
                label={t(playback?.playing ? 'replay.pause' : 'replay.play')}
                disabled={!ready || busy}
                onClick={() => player?.toggle()}
              >
                {playback?.playing ? (
                  <Pause className="size-5" aria-hidden />
                ) : (
                  <Play className="size-5" aria-hidden />
                )}
              </IconButton>
              <span className="w-28 shrink-0 truncate text-sm tabular-nums text-neutral-300">
                {playback
                  ? `${formatTime(playback.position.time)} / ${formatTime(playback.length)}`
                  : '—'}
              </span>
              <Button
                variant="secondary"
                className="w-44 shrink-0 gap-2 rounded-none"
                disabled={!ready || busy || state.clipCount === 0}
                onClick={() => player?.playHighlights()}
              >
                <Clapperboard className="size-4" aria-hidden />
                {t('replay.playHighlights')}
              </Button>
              <span className="min-w-0 flex-1" />
              <IconButton
                label={t(state.labels ? 'replay.hideLabels' : 'replay.showLabels')}
                aria-pressed={state.labels}
                disabled={!ready || busy}
                className={state.labels ? undefined : 'text-neutral-500'}
                onClick={() => state.setLabels(!state.labels)}
              >
                <Captions className="size-5" aria-hidden />
              </IconButton>
              {/* The slider shows over the bar while the speaker is hovered or focused. */}
              <div className="group relative shrink-0">
                <IconButton
                  label={t('replay.volume')}
                  disabled={!ready}
                  onClick={() => player?.setVolume(playback?.volume ? 0 : 1)}
                >
                  {playback?.volume === 0 ? (
                    <VolumeX className="size-5" aria-hidden />
                  ) : (
                    <Volume2 className="size-5" aria-hidden />
                  )}
                </IconButton>
                <div className="invisible absolute bottom-full left-1/2 z-10 flex -translate-x-1/2 items-center border border-white/15 bg-neutral-950 px-3 py-2 opacity-0 transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.1}
                    aria-label={t('replay.volume')}
                    className="w-24 accent-amber-400"
                    disabled={!ready}
                    value={playback?.volume ?? 1}
                    onChange={(event) => player?.setVolume(Number(event.target.value))}
                  />
                </div>
              </div>
              <Button
                variant="primary"
                className="relative h-11 w-44 shrink-0 gap-2 overflow-hidden rounded-none px-2"
                disabled={!ready || busy || (!section && state.clipCount === 0)}
                onClick={() => void state.exportVideo()}
              >
                {/* While exporting, the button fills up as its own progress bar. */}
                {busy ? (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-0 bg-amber-400"
                    style={{ width: `${(state.exporting ?? 0) * 100}%` }}
                  />
                ) : null}
                {busy ? (
                  <LoaderCircle className="relative size-4 animate-spin" aria-hidden />
                ) : (
                  <Download className="size-4" aria-hidden />
                )}
                <span className="relative flex min-w-0 flex-col items-center text-center leading-tight">
                  <span className="max-w-full truncate">
                    {busy
                      ? t('replay.exporting', { percent: Math.round((state.exporting ?? 0) * 100) })
                      : section
                        ? t('replay.exportSection', {
                            length: formatLength(section.end - section.start)
                          })
                        : t('replay.exportHighlights')}
                  </span>
                  {/* The button's height is fixed, so this line coming and going moves nothing. */}
                  {exportTime === null ? null : (
                    <span className="max-w-full truncate text-[11px] font-normal opacity-80">
                      {busy
                        ? t('replay.exportLeft', { time: formatClock(exportTime) })
                        : `~${formatClock(exportTime)}`}
                    </span>
                  )}
                </span>
              </Button>
              <IconButton
                label={t(fullscreen ? 'replay.exitFullscreen' : 'replay.fullscreen')}
                onClick={toggleFullscreen}
              >
                {fullscreen ? (
                  <Minimize className="size-5" aria-hidden />
                ) : (
                  <Maximize className="size-5" aria-hidden />
                )}
              </IconButton>
            </div>
            {/* A line of its own, always present, so the controls never move. */}
            <div className="relative mt-1 flex h-9 items-center gap-3">
              <p className="min-w-0 flex-1 truncate text-xs text-neutral-500" title={hint}>
                {hint}
              </p>
              {/* The app's floating report button sits under this dialog, so the viewer has its own, in a row no control shares. */}
              <button
                type="button"
                onClick={() => useIssueReport.setState({ open: !reportOpen })}
                className="flex h-9 shrink-0 items-center gap-2 rounded-none border border-cyan-300/30 bg-slate-950/90 px-3 text-xs text-cyan-100 transition hover:bg-slate-800"
              >
                <Clipboard className="size-4" aria-hidden />
                {reportLabels[language].title}
              </button>
              {reportOpen && (
                <div className="absolute right-0 bottom-full z-20 mb-2 text-xs">
                  <IssueReportForm />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </ModalDialog>
  )
}
