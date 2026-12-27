import { highlightBusyToast } from './highlight-busy-toast'
import { PguardBadge } from './PguardBadge'
import { WebHelperSetup } from './WebHelperSetup'
import { useWebHelperPromptStore } from './web-helper-prompt.store'
import { isWebRuntime } from '../../web-runtime'
import { useTranslation } from '../i18n/i18n'
import { customRoomErrorOffersTopUp } from './custom-room-top-up'
import { TopUpNow } from '../skins/TopUpNow'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { useRef, useState, type FormEvent, type JSX } from 'react'
import { LockKeyhole, X } from 'lucide-react'
import type { CustomGameRoom } from '../../../../shared/custom-games'
import { Button } from '../../components/ui/Button'
import { useCustomGamesStore } from './custom-games.store'

interface JoinCustomGameModalProps {
  onDownloadClick?: () => void
  room: CustomGameRoom
  onClose: () => void
}

export function JoinCustomGameModal({ onDownloadClick, room, onClose }: JoinCustomGameModalProps): JSX.Element {
  const { t } = useTranslation()
  const nativeReady = useWebHelperPromptStore(state => state.nativeReady)
  const cs13 = room.mode.startsWith('cs13_')
  const needsSetup = (cs13 || room.requirePguard) && isWebRuntime() && !nativeReady
  const joinRoom = useCustomGamesStore((state) => state.joinRoom)
  const error = useCustomGamesStore((state) => state.error)
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const closeRef = useRef<HTMLButtonElement>(null)

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (highlightBusyToast()) return
    if (onDownloadClick) return onDownloadClick()
    if ((room.hasPassword && !password) || needsSetup || submitting) return
    setSubmitting(true)
    void joinRoom(room.id, password, room.hostApiUrl).then((joined) => {
      setSubmitting(false)
      if (joined) onClose()
    })
  }

  return (
    <>
      <ModalDialog
        open
        initialFocusRef={closeRef}
        vguiTitlebar={false}
        onClose={() => {
          if (!submitting) onClose()
        }}
        className="w-[calc(100%-2rem)] max-w-md border border-white/20 bg-neutral-950 shadow-2xl"
        labelledBy="join-custom-game-title"
      >
        <header className="flex items-start justify-between border-b border-white/15 px-6 py-5">
          <div className="flex gap-3">
            <span className="flex size-10 items-center justify-center border border-amber-300/30 bg-amber-300/10 text-amber-300">
              <LockKeyhole className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-bold tracking-[0.18em] text-amber-300 uppercase">
                {room.requirePguard ? <PguardBadge /> : room.hasPassword ? t('customRoom.password') : null}
              </p>
              <h2 id="join-custom-game-title" className="mt-1 text-xl font-semibold text-white">
                {room.name}
              </h2>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="p-2 text-neutral-500 transition hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
            aria-label={t('webHelper.close')}
            disabled={submitting}
            onClick={onClose}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>

        <form className="p-6" onSubmit={submit}>
          {cs13 && needsSetup && <p className="mb-4 text-sm">{t('webHelper.cs13Required')}</p>}
          {room.requirePguard && <p className="mb-4 text-sm">{t('pguard.roomSetup')}</p>}
          {needsSetup && <WebHelperSetup inlineSetup />}
          {room.hasPassword && <label className="grid gap-2 text-xs font-semibold tracking-wide text-neutral-300 uppercase">
            {t('customRoom.password')}
            <input
              className="h-11 border border-white/15 bg-black/45 px-3 text-sm text-white outline-none transition focus:border-sky-400"
              value={password}
              type="password"
              maxLength={64}
              autoComplete="off"
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>}
          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
          <footer className="mt-6 flex justify-end gap-3 border-t border-white/10 pt-5">
            {/* Joining cannot work until the player tops up, so that is the only action offered. */}
            {error && customRoomErrorOffersTopUp(error, t) ? (
              <TopUpNow onOpen={onClose} />
            ) : (
              <Button type="submit" disabled={(room.hasPassword && !password) || Boolean(needsSetup) || (submitting && !onDownloadClick)}>
                {t('pguard.join')}
              </Button>
            )}
          </footer>
        </form>
      </ModalDialog>
    </>
  )
}
