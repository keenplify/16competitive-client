// No value imports: Node's type-stripping test runner loads this file directly.

/** The value of the Play with Bots button in the Play screen's tab row. It is an action, not a tab. */
export const PLAY_BOTS_ACTION = 'play_bots'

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

/** How long the ready check of the tab-row Play with Bots button waits for Accept. */
export const BOT_READY_CHECK_MS = 20_000

/** How long a Play with Bots click waits for the search it started to become active. */
export const BOT_MATCH_AFTER_SEARCH_MS = 60_000

/**
 * What a click on Play with Bots does: 'request' asks for a bot match in the
 * active search, 'search' starts a search first and asks once it is active,
 * and null leaves the button off (a party member who is not the leader, a
 * warmup or a request already under way, or a search that is starting,
 * leaving or already matched).
 */
export function botMatchClick(gate: BotMatchGate): 'request' | 'search' | null {
  if (canRequestBotMatch(gate)) return 'request'
  const leads = !gate.partyLeaderId || gate.partyLeaderId === gate.playerId
  return gate.botsEnabled &&
    gate.queueStatus === 'idle' &&
    !gate.botMatchPending &&
    !gate.warmupBusy &&
    leads
    ? 'search'
    : null
}

/**
 * Where the community wants the button: 'tabs' is left of the Custom Game tab,
 * 'search' is beside the search status (the default), 'hidden' is turned off.
 */
export function playBotsPlacement(
  branding: { playWithBotsEnabled?: boolean; playWithBotsBesideCustom?: boolean } | null | undefined
): 'tabs' | 'search' | 'hidden' {
  if (branding?.playWithBotsEnabled === false) return 'hidden'
  return branding?.playWithBotsBesideCustom === true ? 'tabs' : 'search'
}

/** Puts `action` directly left of the Custom Game tab, wherever the tab order placed it. */
export function placeLeftOfCustom<T extends { value: string }>(tabs: readonly T[], action: T): T[] {
  const index = tabs.findIndex((tab) => tab.value === 'custom')
  if (index < 0) return [...tabs, action]
  return [...tabs.slice(0, index), action, ...tabs.slice(index)]
}
