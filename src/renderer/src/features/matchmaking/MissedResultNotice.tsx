import { useEffect, type JSX } from 'react'
import { toast } from 'react-toastify'
import { Button } from '../../components/ui/Button'
import { useAuthStore } from '../auth/auth.store'
import { useTranslation } from '../i18n/i18n'
import { useNavigationStore } from '../navigation/navigation.store'
import { useMatchmakingStore, type CompletedMatch } from './matchmaking.store'

const TOAST_ID = 'missed-match-result'

/**
 * Drop-in requeues a player into the next warmup seconds after a result, often
 * while the game is still in front (always in the browser). Keep that result in
 * a persistent notice until the player opens or closes it.
 */
export function MissedResultNotice(): null {
  const missed = useMatchmakingStore((state) => state.missedResult)
  const playerId = useAuthStore((state) => state.session?.player.id)
  const { t } = useTranslation()
  useEffect(() => {
    if (!missed || !playerId) {
      toast.dismiss(TOAST_ID)
      return
    }
    const content = <MissedResultContent match={missed} playerId={playerId} t={t} />
    if (toast.isActive(TOAST_ID)) toast.update(TOAST_ID, { render: content })
    else
      toast.info(content, {
        toastId: TOAST_ID,
        autoClose: false,
        closeOnClick: false,
        onClose: () => {
          if (useMatchmakingStore.getState().missedResult?.matchId === missed.matchId)
            useMatchmakingStore.getState().dismissMissedResult()
        }
      })
  }, [missed, playerId, t])
  return null
}

function MissedResultContent({
  match,
  playerId,
  t
}: {
  match: CompletedMatch
  playerId: string
  t: ReturnType<typeof useTranslation>['t']
}): JSX.Element {
  const me = match.players.find((player) => player.id === playerId)
  const team = match.teams.teamA.some((player) => player.id === playerId)
    ? 1
    : match.teams.teamB.some((player) => player.id === playerId)
      ? 2
      : null
  const result =
    match.teamAScore === match.teamBScore || team === null
      ? t('lastMatch.draw')
      : match.winner === team
        ? t('lastMatch.victory')
        : t('lastMatch.defeat')
  const change = me ? me.mmrAfter - me.mmrBefore : 0
  const open = (): void => {
    useMatchmakingStore.getState().reopenMissedResult()
    useNavigationStore.getState().navigate('lobby')
    toast.dismiss(TOAST_ID)
  }
  return (
    <div className="flex flex-col gap-2">
      <span>{t('lastMatch.summary', { result, mmr: `${change >= 0 ? '+' : ''}${change}` })}</span>
      <Button className="self-start rounded-none px-3 py-1 text-xs" onClick={open}>
        {t('lastMatch.view')}
      </Button>
    </div>
  )
}
