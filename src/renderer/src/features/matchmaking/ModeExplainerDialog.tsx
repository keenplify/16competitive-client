import type { JSX } from 'react'
import { CircleHelp } from 'lucide-react'
import type { MatchmakingMode } from '../../../../shared/matchmaking'
import { modeFormat, type ModeFormat } from '../../../../shared/round-format'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { ModalHeader } from '../../components/ui/ModalHeader'
import { useTranslation } from '../i18n/i18n'
import { useCustomGamesStore } from './custom-games.store'
import { useMatchmakingStore } from './matchmaking.store'
import { useModeExplainerStore } from './mode-explainer.store'
import { RoundFormatExplainer } from './RoundFormatExplainer'
import { ffaPool } from './winter-ffa-label'

function useMatchModeFormat(matchId: string, mode: MatchmakingMode): ModeFormat | null {
  const halfRounds = useCustomGamesStore((state) =>
    state.currentRoom?.matchId === matchId ? state.currentRoom.halfRounds : undefined
  )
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

export function ModeExplainerContent({
  format,
  hidden,
  onHiddenChange,
  onClose
}: {
  format: ModeFormat
  hidden: boolean
  onHiddenChange: (hidden: boolean) => void
  onClose: () => void
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <>
      <ModalHeader
        title={t('modeExplainer.title')}
        titleId="mode-explainer-title"
        description={
          format.kind === 'ffa'
            ? t('modeExplainer.ffaTag', { target: format.target })
            : format.race
              ? t('modeExplainer.raceTag', { target: format.roundsToWin })
              : `MR${format.halfRounds}`
        }
        descriptionId="mode-explainer-description"
        closeLabel={t('modeExplainer.close')}
        onClose={onClose}
      />
      <div className="space-y-5 p-6">
        <RoundFormatExplainer format={format} />
        <label className="mx-auto flex w-fit cursor-pointer items-center gap-2 text-sm text-neutral-300">
          <input
            type="checkbox"
            className="size-4 rounded-none accent-sky-400"
            checked={hidden}
            onChange={(event) => onHiddenChange(event.currentTarget.checked)}
          />
          {t('modeExplainer.dontShow')}
        </label>
      </div>
    </>
  )
}

/** Opens once per match after the ready check closes, while the player waits for the server. */
export function ModeExplainerDialog(): JSX.Element | null {
  const match = useMatchmakingStore((state) => state.match)
  return match && match.warmupPhase !== 'WARMUP' ? (
    <MatchModeExplainer matchId={match.matchId} mode={match.mode} />
  ) : null
}

function MatchModeExplainer({
  matchId,
  mode
}: {
  matchId: string
  mode: MatchmakingMode
}): JSX.Element | null {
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
    <ModalDialog
      open={reopenedMatchId === matchId || (waiting && !hidden && seenMatchId !== matchId)}
      onClose={() => close(matchId)}
      labelledBy="mode-explainer-title"
      describedBy="mode-explainer-description"
      className="max-w-xl"
      vguiTitlebar={false}
    >
      <ModeExplainerContent
        format={format}
        hidden={hidden}
        onHiddenChange={setHidden}
        onClose={() => close(matchId)}
      />
    </ModalDialog>
  )
}
