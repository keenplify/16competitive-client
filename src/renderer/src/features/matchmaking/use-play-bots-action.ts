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
import {
  BOT_MATCH_AFTER_SEARCH_MS,
  BOT_READY_CHECK_MS,
  PLAY_BOTS_ACTION,
  botMatchClick,
  playBotsPlacement
} from './play-with-bots'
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
 * same bot match as the button beside the search status, after a ready check:
 * a click only opens it, and nothing starts until the player accepts. Without a
 * search, accepting starts one with `startSearch` (the Find a Game action) and
 * asks as soon as that search is active. Declining or letting it run out starts nothing.
 */
export function usePlayBotsAction(): {
  item: TabListItem<typeof PLAY_BOTS_ACTION> | null
  /** Opens the ready check. */
  play: () => void
  /** When the open ready check runs out; null while it is closed. */
  readyCheckUntil: number | null
  accept: (startSearch: () => void) => void
  decline: () => void
} {
  const { t } = useTranslation()
  const placement = usePartnerBrandingStore((state) => playBotsPlacement(state.branding))
  const queueStatus = useMatchmakingStore((state) => state.queueStatus)
  const queueStartedAt = useMatchmakingStore((state) => state.queueStartedAt)
  const selectedMode = useMatchmakingStore((state) => state.selectedMode)
  const botFillOptIn = useMatchmakingStore((state) => state.botFillOptIn)
  const botMatchPending = useMatchmakingStore((state) => state.botMatchPending)
  const playWithBots = useMatchmakingStore((state) => state.playWithBots)
  const afterSearchUntil = useMatchmakingStore((state) => state.botMatchAfterSearchUntil)
  const setAfterSearch = useMatchmakingStore((state) => state.setBotMatchAfterSearch)
  const readyCheckUntil = useMatchmakingStore((state) => state.botReadyCheckUntil)
  const setReadyCheck = useMatchmakingStore((state) => state.setBotReadyCheck)
  const warmupBusy = useQueueWarmupStore(
    (state) => Boolean(state.matchId) || state.status === 'starting' || state.status === 'leaving'
  )
  const partyLeaderId = usePartyStore((state) => state.party?.leaderId)
  const playerId = useAuthStore((state) => state.session?.player.id)

  const shown = placement === 'tabs'
  const ranked = isCs16RankedMode(selectedMode)
  // FFA has no bot match from this button, as beside the search status.
  const click =
    shown && selectedMode !== 'ffa'
      ? botMatchClick({
          botsEnabled: true,
          queueStatus,
          botFillOptIn,
          botMatchPending,
          warmupBusy,
          partyLeaderId,
          playerId
        })
      : null
  const suggest = useSearchedAMinute(queueStartedAt, click === 'request')

  // The search a Play with Bots click started is active: ask for the bot match.
  // A search that began after the wait ran out is an ordinary one.
  useEffect(() => {
    if (afterSearchUntil === null || queueStatus !== 'queued') return
    setAfterSearch(null)
    if (Date.now() <= afterSearchUntil) void playWithBots()
  }, [afterSearchUntil, queueStatus, playWithBots, setAfterSearch])

  // The button went off while its ready check was open (a match arrived, the
  // party changed leader): there is nothing left to accept.
  useEffect(() => {
    if (readyCheckUntil !== null && click === null) setReadyCheck(null)
  }, [readyCheckUntil, click, setReadyCheck])

  const play = (): void => {
    if (click !== null) setReadyCheck(Date.now() + BOT_READY_CHECK_MS)
  }
  const decline = (): void => setReadyCheck(null)
  const accept = (startSearch: () => void): void => {
    setReadyCheck(null)
    if (click === 'request') void playWithBots()
    if (click !== 'search') return
    setAfterSearch(Date.now() + BOT_MATCH_AFTER_SEARCH_MS)
    startSearch()
  }
  if (!shown) return { item: null, play, readyCheckUntil: null, accept, decline }

  return {
    play,
    readyCheckUntil,
    accept,
    decline,
    item: {
      value: PLAY_BOTS_ACTION,
      action: true,
      highlighted: suggest,
      disabled: click === null,
      label: t(suggest && ranked ? 'rankedWarmup.botMmr' : 'activity.playBots'),
      title: t(
        click !== null
          ? 'activity.playBotsOpensReady'
          : queueStatus !== 'queued'
            ? 'activity.botUnavailable'
            : !isWebRuntime() && ranked
              ? 'warmup.rankedBotsHelp'
              : 'activity.playBotsHint'
      )
    }
  }
}
