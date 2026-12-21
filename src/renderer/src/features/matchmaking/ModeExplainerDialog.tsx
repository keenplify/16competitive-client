import { useId, useState, type JSX, type ReactNode } from 'react'
import { CircleHelp } from 'lucide-react'
import type { MatchmakingMode } from '../../../../shared/matchmaking'
import { modeFormat, type ModeFormat } from '../../../../shared/round-format'
import { DialogHelpButton } from '../../components/ui/DialogHelpButton'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { ModalHeader } from '../../components/ui/ModalHeader'
import { useTranslation } from '../i18n/i18n'
import { useCustomGamesStore } from './custom-games.store'
import { useMatchmakingStore } from './matchmaking.store'
import { useModeExplainerStore } from './mode-explainer.store'
import { RoundFormatExplainer } from './RoundFormatExplainer'
import { ffaPool } from './winter-ffa-label'
import { roomHalfRoundsOf } from '../../../../shared/custom-games'

function useMatchModeFormat(matchId: string, mode: MatchmakingMode): ModeFormat | null {
  const room = useCustomGamesStore((state) =>
    state.currentRoom?.matchId === matchId ? state.currentRoom : null
  )
  const customRoom = useMatchmakingStore(
    (state) => state.match?.matchId === matchId && state.match.isCustomRoom === true
  )
  // Custom rooms play MR12 like matchmaking unless they chose race to 30.
  const halfRounds = (room && roomHalfRoundsOf(room)) ?? (room || customRoom ? 15 : undefined)
  const winter = useMatchmakingStore(
    (state) => state.match?.matchId === matchId && ffaPool(state.match.mapId) === 'winter_ffa'
  )
  return modeFormat(mode, { halfRounds, winter })
}

/** The help icon beside the mode name; it reopens the explainer at any time. */
export function ModeExplainerButton({
  matchId,
  mode
}: {
  matchId: string
  mode: MatchmakingMode
}): JSX.Element | null {
  const { t } = useTranslation()
  const reopen = useModeExplainerStore((state) => state.reopen)
  if (!useMatchModeFormat(matchId, mode)) return null
  return (
    <button
      type="button"
      className="grid size-8 shrink-0 place-items-center text-neutral-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-300"
      aria-label={t('modeExplainer.title')}
      title={t('modeExplainer.title')}
      onClick={() => reopen(matchId)}
    >
      <CircleHelp className="size-5" aria-hidden="true" />
    </button>
  )
}

export function MatchModePreviewButton({
  matchId,
  mode,
  modeName
}: {
  matchId: string
  mode: MatchmakingMode
  modeName: string
}): JSX.Element | null {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const format = useMatchModeFormat(matchId, mode)
  if (!format) return null

  return (
    <>
      <DialogHelpButton
        label={`${t('modeExplainer.title')} (${modeName})`}
        onClick={() => setOpen(true)}
      />
      <ModeExplainerModal format={format} open={open} onClose={() => setOpen(false)} />
    </>
  )
}

function ModeExplainerModal({
  format,
  open,
  children,
  onClose
}: {
  format: ModeFormat
  open: boolean
  children?: ReactNode
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  const titleId = useId()
  const descriptionId = useId()
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      describedBy={descriptionId}
      className="max-w-xl"
      vguiTitlebar={false}
    >
      <ModalHeader
        title={t('modeExplainer.title')}
        titleId={titleId}
        description={
          format.kind === 'ffa'
            ? t('modeExplainer.ffaTag', { target: format.target })
            : format.kind === 'firstTo' || format.race
              ? t('modeExplainer.raceTag', { target: format.roundsToWin })
              : `MR${format.halfRounds}`
        }
        descriptionId={descriptionId}
        closeLabel={t('modeExplainer.close')}
        onClose={onClose}
      />
      <div className="space-y-5 p-6">
        <RoundFormatExplainer format={format} />
        {children}
      </div>
    </ModalDialog>
  )
}

/** Opens once per match after the ready check closes, while the player waits for the server. */
export function ModeExplainerDialog(): JSX.Element | null {
  const match = useMatchmakingStore((state) => state.match)
  const previewFormat = useModeExplainerStore((state) => state.previewFormat)
  const closePreview = useModeExplainerStore((state) => state.closePreview)
  if (previewFormat) {
    return <ModeExplainerModal format={previewFormat} open onClose={closePreview} />
  }
  // Mounted during warmup too, so the help icon opens it; it only opens by itself afterwards.
  return match ? (
    <MatchModeExplainer
      matchId={match.matchId}
      mode={match.mode}
      warmup={match.warmupPhase === 'WARMUP'}
    />
  ) : null
}

function MatchModeExplainer({
  matchId,
  mode,
  warmup
}: {
  matchId: string
  mode: MatchmakingMode
  warmup: boolean
}): JSX.Element | null {
  const { t } = useTranslation()
  const waiting = useMatchmakingStore((state) =>
    ['countdown', 'starting_server', 'server_ready'].includes(state.queueStatus)
  )
  const format = useMatchModeFormat(matchId, mode)
  const seenMatchId = useModeExplainerStore((state) => state.seenMatchId)
  const reopenedMatchId = useModeExplainerStore((state) => state.reopenedMatchId)
  const hidden = useModeExplainerStore((state) => state.hidden)
  const setHidden = useModeExplainerStore((state) => state.setHidden)
  const close = useModeExplainerStore((state) => state.close)
  if (!format) return null
  return (
    <ModeExplainerModal
      format={format}
      open={reopenedMatchId === matchId || (waiting && !warmup && !hidden && seenMatchId !== matchId)}
      onClose={() => close(matchId)}
    >
      <label className="mx-auto flex w-fit cursor-pointer items-center gap-2 text-sm text-neutral-300">
        <input
          type="checkbox"
          className="size-4 rounded-none accent-sky-400"
          checked={hidden}
          onChange={(event) => setHidden(event.currentTarget.checked)}
        />
        {t('modeExplainer.dontShow')}
      </label>
    </ModeExplainerModal>
  )
}
