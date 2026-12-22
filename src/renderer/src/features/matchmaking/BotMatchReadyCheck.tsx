import { useEffect, useState, type JSX } from 'react'
import { Button } from '../../components/ui/Button'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { useTranslation } from '../i18n/i18n'
import './match-ready.css'

interface BotMatchReadyCheckProps {
  /** When the ready check runs out, in local time. */
  until: number
  onAccept: () => void
  onDecline: () => void
}

/**
 * The ready check of the tab-row Play with Bots button. It runs in the launcher
 * before anything is asked of the server, so declining or letting it run out
 * starts no search and no game. Decline is its one close control.
 */
export function BotMatchReadyCheck({
  until,
  onAccept,
  onDecline
}: BotMatchReadyCheckProps): JSX.Element {
  const { t } = useTranslation()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(timer)
  }, [])
  const expired = now >= until
  useEffect(() => {
    if (expired) onDecline()
  }, [expired, onDecline])
  const seconds = Math.max(0, Math.ceil((until - now) / 1000))

  return (
    <ModalDialog
      open
      vguiTitlebar={false}
      onClose={onDecline}
      className="match-ready-dialog m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] max-w-none overflow-y-auto border-0 bg-transparent p-1 outline-none"
      labelledBy="bot-ready-title"
      describedBy="bot-ready-details"
    >
      <div className="match-ready-check w-full min-w-0 text-white">
        <div className="match-ready-window-title hidden">{t('match.ready.windowTitle')}</div>
        <section className="match-ready-card relative border-4 border-emerald-400 bg-[linear-gradient(110deg,rgba(3,51,25,0.92),rgba(3,28,20,0.88))] p-4 text-center shadow-[0_0_0_3px_rgba(34,197,94,0.2),0_16px_45px_rgba(0,0,0,0.6),inset_0_0_45px_rgba(0,0,0,0.45)] sm:p-6">
          <h1
            id="bot-ready-title"
            className="inline-block border-b border-emerald-300/70 pb-1 text-2xl font-light tracking-wide text-emerald-200 uppercase sm:text-3xl"
          >
            {t('activity.botReady.title')}
          </h1>
          <div className="match-ready-timer mt-5">
            <p className="font-mono text-3xl font-bold tabular-nums text-emerald-200">
              0:{String(seconds).padStart(2, '0')}
            </p>
            <p className="mt-1 text-xs tracking-[0.14em] text-emerald-100/65 uppercase">
              {t('activity.botReady.timer')}
            </p>
          </div>
          <div className="match-ready-actions mt-5 flex flex-wrap justify-center gap-3">
            <Button
              className="min-w-40 rounded-none bg-emerald-400 text-base font-extrabold text-emerald-950 uppercase shadow-[0_4px_0_rgb(5,100,55)] hover:bg-emerald-300"
              onClick={onAccept}
            >
              {t('activity.botReady.accept')}
            </Button>
            <Button
              className="min-w-28 rounded-none border border-white/15 px-6 text-white/65 uppercase hover:border-white/35"
              variant="ghost"
              onClick={onDecline}
            >
              {t('activity.botReady.decline')}
            </Button>
          </div>
          <p id="bot-ready-details" className="mt-4 text-sm leading-relaxed text-emerald-100">
            {t('activity.botReady.details')}
          </p>
        </section>
      </div>
    </ModalDialog>
  )
}
