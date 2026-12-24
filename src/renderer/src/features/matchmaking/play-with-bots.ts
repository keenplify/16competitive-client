// No value imports: Node's type-stripping test runner loads this file directly.

/** The value of the Play with Bots tab in the Play screen's tab row. */
export const PLAY_BOTS_TAB = 'play_bots'

export interface BotMatchGate {
  /** The community shows Play with Bots. */
  botsEnabled: boolean
  queueStatus: string
  botFillOptIn: boolean
  botMatchPending: boolean
  /** A warmup session exists or is starting or leaving. */
  warmupBusy: boolean
  partyLeaderId?: string | null
  playerId?: string
}

/** Whether the player may ask for a bot match now: it needs an active search led by this player. */
export function canRequestBotMatch({
  botsEnabled,
  queueStatus,
  botFillOptIn,
  botMatchPending,
  warmupBusy,
  partyLeaderId,
  playerId
}: BotMatchGate): boolean {
  return (
    botsEnabled &&
    queueStatus === 'queued' &&
    !botFillOptIn &&
    !botMatchPending &&
    !warmupBusy &&
    (!partyLeaderId || partyLeaderId === playerId)
  )
}

/** How long a search started from the Play with Bots tab may take to become active and still ask for bots. */
export const BOT_MATCH_AFTER_SEARCH_MS = 120_000

/** Whether a search starting now was started from the Play with Bots tab (`until`: when its wait runs out). */
export function searchAsksForBots(until: number | null, now = Date.now()): boolean {
  return until !== null && now <= until
}

/**
 * The mode the Play with Bots tab searches in: the selected mode when it has
 * bot matches, otherwise the first that does. Null when none is offered.
 */
export function botTabMode<T extends string>(
  selectedMode: string,
  botModes: readonly T[]
): T | null {
  return botModes.find((mode) => mode === selectedMode) ?? botModes[0] ?? null
}

/**
 * Where the community wants Play with Bots: 'tabs' is a tab left of the Custom Game tab,
 * 'search' is a button beside the search status (the default), 'hidden' is turned off.
 */
export function playBotsPlacement(
  branding: { playWithBotsEnabled?: boolean; playWithBotsBesideCustom?: boolean } | null | undefined
): 'tabs' | 'search' | 'hidden' {
  if (branding?.playWithBotsEnabled === false) return 'hidden'
  return branding?.playWithBotsBesideCustom === true ? 'tabs' : 'search'
}

/** Puts `tab` directly left of the Custom Game tab, wherever the tab order placed it. */
export function placeLeftOfCustom<T extends { value: string }>(tabs: readonly T[], tab: T): T[] {
  const index = tabs.findIndex((tab) => tab.value === 'custom')
  if (index < 0) return [...tabs, tab]
  return [...tabs.slice(0, index), tab, ...tabs.slice(index)]
}
