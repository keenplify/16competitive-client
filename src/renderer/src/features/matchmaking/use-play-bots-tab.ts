import { useEffect } from 'react'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { useMatchmakingStore } from './matchmaking.store'
import { BOT_MATCH_AFTER_SEARCH_MS, playBotsPlacement } from './play-with-bots'

/**
 * The Play with Bots tab of the Play screen, for communities that show it left
 * of Custom Game. It is a tab like the others: opening it shows the map pool
 * and starts nothing. Find a Game on it starts a search with the picked maps
 * and asks for a bot match as soon as that search is active, so the match is
 * found, accepted and shown the same way as in every other mode.
 */
export function usePlayBotsTab(): {
  /** The community shows the tab. */
  shown: boolean
  /** The tab is the open one. */
  active: boolean
  open: () => void
  close: () => void
  /** Call when Find a Game starts a search from this tab. */
  armSearch: () => void
} {
  const shown = usePartnerBrandingStore((state) => playBotsPlacement(state.branding) === 'tabs')
  const queueStatus = useMatchmakingStore((state) => state.queueStatus)
  const playWithBots = useMatchmakingStore((state) => state.playWithBots)
  const botsTab = useMatchmakingStore((state) => state.botsTab)
  const setBotsTab = useMatchmakingStore((state) => state.setBotsTab)
  const afterSearchUntil = useMatchmakingStore((state) => state.botMatchAfterSearchUntil)
  const setAfterSearch = useMatchmakingStore((state) => state.setBotMatchAfterSearch)

  // The search Find a Game started on this tab is active: ask for the bot match.
  // A search that began after the wait ran out is an ordinary one, and a match
  // that arrived without a search needs no request.
  useEffect(() => {
    if (afterSearchUntil === null || queueStatus === 'idle' || queueStatus === 'joining') return
    setAfterSearch(null)
    if (queueStatus === 'queued' && Date.now() <= afterSearchUntil) void playWithBots()
  }, [afterSearchUntil, queueStatus, playWithBots, setAfterSearch])

  // The community moved or turned off the tab while it was open.
  useEffect(() => {
    if (!shown && botsTab) setBotsTab(false)
  }, [shown, botsTab, setBotsTab])

  return {
    shown,
    active: shown && botsTab,
    open: () => setBotsTab(true),
    close: () => {
      setBotsTab(false)
      setAfterSearch(null)
    },
    armSearch: () => setAfterSearch(Date.now() + BOT_MATCH_AFTER_SEARCH_MS)
  }
}
