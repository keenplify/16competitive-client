import type { MatchmakingMode } from '../../../../shared/matchmaking'

// No value imports: Node's type-stripping test runner loads this file directly.

/** Every tab the Play screen can show, in the built-in default order. */
export const PLAY_TAB_IDS = [
  'competitive',
  'cs13',
  'custom',
  'partner',
  'winter_ffa',
  'ffa',
  'arena'
] as const
export type PlayTabId = (typeof PLAY_TAB_IDS)[number]

export const isPlayTabId = (value: unknown): value is PlayTabId =>
  typeof value === 'string' && (PLAY_TAB_IDS as readonly string[]).includes(value)

/** The queue modes each tab offers, used to place it by the community's mode order. */
const TAB_MODES: Record<PlayTabId, readonly MatchmakingMode[]> = {
  competitive: ['5v5', '3v3', 'unrated'],
  custom: [],
  partner: [],
  winter_ffa: ['ffa'],
  ffa: ['ffa'],
  arena: ['arena'],
  cs13: ['cs13_3v3', 'cs13_1v1']
}

/**
 * The order a player sees before arranging the tabs themselves. Tabs whose
 * modes the community ordered come first, by the earliest of their modes; the
 * rest keep the built-in order. `legacyFirst` keeps the Legacy 1.3 tab first.
 */
export function defaultPlayTabOrder({
  legacyFirst = false,
  modeOrder = []
}: { legacyFirst?: boolean; modeOrder?: readonly string[] } = {}): PlayTabId[] {
  const rank = (tab: PlayTabId): number => {
    if (legacyFirst && tab === 'cs13') return -1
    const positions = TAB_MODES[tab]
      .map((mode) => modeOrder.indexOf(mode))
      .filter((index) => index >= 0)
    return positions.length ? Math.min(...positions) : Number.POSITIVE_INFINITY
  }
  // Array sort is stable, so unranked tabs and ties keep the built-in order.
  return [...PLAY_TAB_IDS].sort((left, right) => {
    const difference = rank(left) - rank(right)
    return Number.isNaN(difference) ? 0 : difference
  })
}

/** A saved order: known tab IDs only, each once. Anything else means no saved order. */
export function parsePlayTabOrder(value: unknown): PlayTabId[] | undefined {
  if (!Array.isArray(value)) return undefined
  const order = [...new Set(value.filter(isPlayTabId))]
  return order.length ? order : undefined
}

/** The player's saved order, followed by tabs it does not mention in the default order. */
export function resolvePlayTabOrder(
  saved: readonly PlayTabId[] | undefined,
  fallback: readonly PlayTabId[]
): PlayTabId[] {
  const order = [...new Set((saved ?? []).filter(isPlayTabId))]
  for (const tab of [...fallback, ...PLAY_TAB_IDS]) if (!order.includes(tab)) order.push(tab)
  return order
}

/** Sorts the shown tabs by `order`. */
export function sortPlayTabs<T extends { value: string }>(
  items: readonly T[],
  order: readonly PlayTabId[]
): T[] {
  const position = (item: T): number => {
    const index = order.indexOf(item.value as PlayTabId)
    return index < 0 ? order.length : index
  }
  return [...items].sort((left, right) => position(left) - position(right))
}

/**
 * Moves `tab` one step among the `visible` tabs; hidden tabs keep their places
 * in the full order so they return where they were.
 */
export function movePlayTab(
  order: readonly PlayTabId[],
  visible: readonly PlayTabId[],
  tab: PlayTabId,
  direction: -1 | 1
): PlayTabId[] {
  const shown = order.filter((id) => visible.includes(id))
  const neighbour = shown[shown.indexOf(tab) + direction]
  if (!shown.includes(tab) || !neighbour) return [...order]
  return placePlayTab(order, tab, neighbour)
}

/** Puts `tab` where `target` is: after it when moving later, before it when moving earlier. */
export function placePlayTab(
  order: readonly PlayTabId[],
  tab: PlayTabId,
  target: PlayTabId
): PlayTabId[] {
  const from = order.indexOf(tab)
  const to = order.indexOf(target)
  if (from < 0 || to < 0 || from === to) return [...order]
  const next = order.filter((id) => id !== tab)
  const targetIndex = next.indexOf(target)
  next.splice(from < to ? targetIndex + 1 : targetIndex, 0, tab)
  return next
}
