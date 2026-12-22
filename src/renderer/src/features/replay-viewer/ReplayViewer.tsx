import { useEffect, useRef, useState, type JSX, type KeyboardEvent } from 'react'
import {
  Captions,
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
import { useTranslation } from '../i18n/i18n'
import { useMatchDemoStore } from '../profile/match-demo.store'
import { replayViewerParts, useReplayViewerStore } from './replay-viewer.store'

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

/**
 * The match replay drawn in the app: the followed player's highlights first,
 * then any moment of the match from the timeline, with MP4 export.
 */
export function ReplayViewer(): JSX.Element | null {
  const { t } = useTranslation()
  const state = useReplayViewerStore()
  const openInGame = useMatchDemoStore((store) => store.openInGame)
  const stage = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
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
      event.code === 'Space' && !event.altKey && !event.ctrlKey && !event.metaKey && !typing(event.target)
    const down = (event: globalThis.KeyboardEvent): void => {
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

  if (state.status === 'closed') return null
  const { player } = replayViewerParts()
  const playback = state.playback
  const ready = state.status === 'ready' && Boolean(player)
  const busy = state.exporting !== null
  const section = playback?.section ?? null

  const toggleFullscreen = (): void => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void frame.current?.requestFullscreen().catch(() => undefined)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (!player || busy || event.altKey || event.ctrlKey || event.metaKey) return
    if ((event.target as HTMLElement).closest('input, select, textarea')) return
    // Space is handled for the whole window below.
    if (event.code === 'Space') return
    const time = player.state.position.time
    const actions: Record<string, () => void> = {
      KeyK: () => player.toggle(),
      ArrowLeft: () => player.seek(time - SEEK_STEP),
      ArrowRight: () => player.seek(time + SEEK_STEP),
      ArrowUp: () => player.setVolume(player.state.volume + 0.1),
      ArrowDown: () => player.setVolume(player.state.volume - 0.1),
      KeyF: toggleFullscreen
    }
    const action = actions[event.code]
    if (!action) return
    event.preventDefault()
    action()
  }

  const loadingKey = state.status === 'demo' ? 'replay.loadingDemo' : 'replay.loadingMap'
  const hint = state.missingMap
    ? t('replay.mapMissing', { map: state.missingMap })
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
      <div className="flex h-full min-h-0 flex-col" onKeyDown={onKeyDown}>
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
          <span className="min-w-0 flex-1" />
          {state.canOpenInGame && state.matchId && (
            <Button
              variant="secondary"
              className="w-44 shrink-0 gap-2 rounded-none"
              disabled={busy}
              onClick={() => {
                const matchId = state.matchId!
                state.close()
                void openInGame(matchId)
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
              onClick={() => player?.toggle()}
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
              <span className="w-56 shrink-0 truncate text-sm tabular-nums text-neutral-300">
                {playback
                  ? `${t(playback.position.mode === 'reel' ? 'replay.highlights' : 'replay.match')} ${formatTime(playback.position.time)} / ${formatTime(playback.length)}`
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
              <input
                type="range"
                min={0}
                max={1}
                step={0.1}
                aria-label={t('replay.volume')}
                className="w-24 shrink-0 accent-amber-400"
                disabled={!ready}
                value={playback?.volume ?? 1}
                onChange={(event) => player?.setVolume(Number(event.target.value))}
              />
              <Button
                variant="primary"
                className="w-60 shrink-0 gap-2 rounded-none"
                disabled={!ready || busy || (!section && state.clipCount === 0)}
                onClick={() => void state.exportVideo()}
              >
                {busy ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Download className="size-4" aria-hidden />
                )}
                <span className="truncate">
                  {busy
                    ? t('replay.exporting', { percent: Math.round((state.exporting ?? 0) * 100) })
                    : section
                      ? t('replay.exportSection', {
                          length: formatLength(section.end - section.start)
                        })
                      : t('replay.exportHighlights')}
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
            <p className="mt-1 min-h-4 truncate text-xs text-neutral-500" title={hint}>
              {hint}
            </p>
          </div>
        </div>
      </div>
    </ModalDialog>
  )
}
