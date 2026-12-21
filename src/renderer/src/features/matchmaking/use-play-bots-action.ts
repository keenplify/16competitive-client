import { useEffect, useState } from 'react'
import { isCs16RankedMode } from '../../../../shared/matchmaking'
import { serverClockNow } from '../../../../shared/server-clock'
import type { TabListItem } from '../../components/ui/TabList'
import { isWebRuntime } from '../../web-runtime'
import { useAuthStore } from '../auth/auth.store'
import { useTranslation } from '../i18n/i18n'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { usePartyStore } from '../party/party.store'
import { useMatchmakingStore } from './matchmaking.store'
import { PLAY_BOTS_ACTION, canRequestBotMatch, playBotsPlacement } from './play-with-bots'
import { useQueueWarmupStore } from './queue-warmup.store'

const SUGGEST_AFTER_MS = 60_000

/** True once this search has run for a minute. One timer, so the Play screen does not re-render every second. */
function useSearchedAMinute(queueStartedAt: number | null, active: boolean): boolean {
  const [reachedFor, setReachedFor] = useState<number | null>(null)
  useEffect(() => {
    if (!active || queueStartedAt === null) return
    const wait = Math.max(0, queueStartedAt + SUGGEST_AFTER_MS - serverClockNow())
    const timer = window.setTimeout(() => setReachedFor(queueStartedAt), wait)
    return () => window.clearTimeout(timer)
  }, [active, queueStartedAt])
  return active && queueStartedAt !== null && reachedFor === queueStartedAt
}

/**
 * The Play with Bots button for the Play screen's tab row, for communities that
 * show it left of Custom Game. Null for every other community. It asks for the
 * same bot match as the button beside the search status.
 */
export function usePlayBotsAction(): {
  item: TabListItem<typeof PLAY_BOTS_ACTION> | null
  play: () => void
} {
  const { t } = useTranslation()
  const placement = usePartnerBrandingStore((state) => playBotsPlacement(state.branding))
  const queueStatus = useMatchmakingStore((state) => state.queueStatus)
  const queueStartedAt = useMatchmakingStore((state) => state.queueStartedAt)
  const selectedMode = useMatchmakingStore((state) => state.selectedMode)
  const botFillOptIn = useMatchmakingStore((state) => state.botFillOptIn)
  const botMatchPending = useMatchmakingStore((state) => state.botMatchPending)
  const playWithBots = useMatchmakingStore((state) => state.playWithBots)
  const warmupBusy = useQueueWarmupStore(
    (state) => Boolean(state.matchId) || state.status === 'starting' || state.status === 'leaving'
  )
  const partyLeaderId = usePartyStore((state) => state.party?.leaderId)
  const playerId = useAuthStore((state) => state.session?.player.id)

  const shown = placement === 'tabs'
  const ranked = isCs16RankedMode(selectedMode)
  // FFA has no bot match from this button, as beside the search status.
  const canPlay =
    shown &&
    selectedMode !== 'ffa' &&
    canRequestBotMatch({
      botsEnabled: true,
      queueStatus,
      botFillOptIn,
      botMatchPending,
      warmupBusy,
      partyLeaderId,
      playerId
    })
  const suggest = useSearchedAMinute(queueStartedAt, canPlay)
  const play = (): void => void playWithBots()
  if (!shown) return { item: null, play }

  return {
    play,
    item: {
      value: PLAY_BOTS_ACTION,
      action: true,
      highlighted: suggest,
      disabled: !canPlay,
      label: t(suggest && ranked ? 'rankedWarmup.botMmr' : 'activity.playBots'),
      title: t(
        queueStatus !== 'queued'
          ? 'activity.botUnavailable'
          : !isWebRuntime() && ranked
            ? 'warmup.rankedBotsHelp'
            : 'activity.playBotsHint'
      )
    }
  }
}
