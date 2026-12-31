import { useEffect, useState, type JSX } from 'react'
import { Slide, ToastContainer } from 'react-toastify'
import { ReplayViewer } from '../renderer/src/features/replay-viewer/ReplayViewer'
import { useReplayViewerStore } from '../renderer/src/features/replay-viewer/replay-viewer.store'
import { I18nRuntime } from '../renderer/src/features/i18n/I18nRuntime'
import { useTranslation } from '../renderer/src/features/i18n/i18n'
import { parseLiveGame } from '../shared/live-watch'
import { requestJson } from './browser-session'
import 'react-toastify/dist/ReactToastify.css'
import '../renderer/src/assets/toast.css'

type LoadState = 'loading' | 'waiting' | 'open' | 'replay' | 'failed'

/** Who the replay follows first, when the link names a player. */
const followedPlayer = (): string[] => {
  const name = new URLSearchParams(location.search).get('player')?.trim()
  return name && name.length <= 64 ? [name] : []
}

/**
 * Closing the viewer goes back to where the visitor came from: the page before in
 * this tab, or the tab before when the link opened a new one. A tab the browser
 * will not close goes to the website instead.
 */
const leave = (): void => {
  if (history.length > 1) return history.back()
  window.close()
  window.setTimeout(() => {
    location.href = 'https://papamo.dev/16competitive'
  }, 300)
}

/**
 * Spectating has its own shell: no account, game setup or matchmaking controllers.
 * A match that is over opens as its replay, so a shared link keeps working.
 */
export function PublicLiveWatch({ matchId }: { matchId: string }): JSX.Element {
  const { t } = useTranslation()
  const [load, setLoad] = useState<LoadState>('loading')
  useEffect(() => {
    let disposed = false
    let timer = 0
    const check = async (): Promise<void> => {
      try {
        const body = await requestJson<{ game: unknown; delaySeconds: number; ready: boolean }>(
          `/live-watch/${matchId}`
        )
        if (disposed) return
        const game = parseLiveGame(body.game)
        if (
          !game ||
          typeof body.ready !== 'boolean' ||
          !Number.isSafeInteger(body.delaySeconds) ||
          body.delaySeconds < 0 ||
          body.delaySeconds > 3600
        )
          throw new Error('LIVE_WATCH_UNAVAILABLE')
        if (!body.ready) {
          setLoad('waiting')
          timer = window.setTimeout(() => void check(), 15_000)
          return
        }
        setLoad('open')
        await useReplayViewerStore.getState().openLive(game, body.delaySeconds)
      } catch (error) {
        if (disposed) return
        const over = error && typeof error === 'object' && 'status' in error && error.status === 404
        if (!over) return setLoad('failed')
        // Not live any more, or never was: the viewer reports a replay that cannot be had.
        setLoad('replay')
        await useReplayViewerStore.getState().open(matchId, followedPlayer())
      }
    }
    void check()
    // The viewer is this page: once the visitor closes it, nothing is left to see here.
    const closed = useReplayViewerStore.subscribe((state, before) => {
      if (!disposed && state.status === 'closed' && before.status !== 'closed') leave()
    })
    return () => {
      disposed = true
      closed()
      window.clearTimeout(timer)
      useReplayViewerStore.getState().close()
    }
  }, [matchId])
  return (
    <>
      <I18nRuntime />
      <main className="grid min-h-screen place-content-center gap-4 bg-neutral-950 p-6 text-center text-neutral-100">
        <h1 className="text-2xl font-bold">
          {t(load === 'replay' ? 'replay.title' : 'live.title')}
        </h1>
        <p className="min-h-6" role="status">
          {load !== 'replay' &&
            t(
              load === 'failed'
                ? 'live.unavailable'
                : load === 'waiting'
                  ? 'live.waiting'
                  : load === 'open'
                    ? 'live.watching'
                    : 'live.connecting'
            )}
        </p>
        {load !== 'replay' && (
          <p className="text-sm text-neutral-400">{t('live.delay', { minutes: 5 })}</p>
        )}
        <a className="text-amber-300 underline underline-offset-4" href="/pwa/">
          1.6 Competitive
        </a>
      </main>
      <ReplayViewer />
      <ToastContainer
        position="top-left"
        theme="dark"
        autoClose={3500}
        transition={Slide}
        className="launcher-toast-container"
      />
    </>
  )
}
