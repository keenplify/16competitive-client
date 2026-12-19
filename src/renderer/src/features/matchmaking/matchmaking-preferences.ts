import { isMatchmakingMode, type MatchmakingMode } from '../../../../shared/matchmaking'
import { parsePlayTabOrder, type PlayTabId } from './play-tab-order'

export type PersistedPlayView = 'matchmaking' | 'custom' | 'partner'

interface MatchmakingPreferences {
  lastMode?: MatchmakingMode
  ffaTab?: 'winter_ffa' | 'ffa'
  playView?: PersistedPlayView
  mapIdsByMode?: Partial<Record<MatchmakingMode | 'winter_ffa', string[]>>
  // Remember every offered map so new maps default on only once per mode.
  seenMapIdsByMode?: Partial<Record<MatchmakingMode | 'winter_ffa', string[]>>
  // Remember offered review maps so a manual deselection survives catalog refreshes.
  seenReviewMapIdsByMode?: Partial<Record<MatchmakingMode | 'winter_ffa', string[]>>
  // The player's own Play-screen tab order; absent means the default order.
  tabOrder?: PlayTabId[]
}

const storageKey = (playerId: string): string => `matchmaking-preferences:v1:${playerId}`

export function readMatchmakingPreferences(playerId: string | undefined): MatchmakingPreferences {
  if (!playerId) return {}
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(storageKey(playerId)) ?? '{}')
    if (!value || typeof value !== 'object') return {}
    const saved = value as Record<string, unknown>
    const readMapIds = (
      value: unknown
    ): Partial<Record<MatchmakingMode | 'winter_ffa', string[]>> => {
      const result: Partial<Record<MatchmakingMode | 'winter_ffa', string[]>> = {}
      if (!value || typeof value !== 'object') return result
      for (const [mode, mapIds] of Object.entries(value)) {
        if ((mode === 'winter_ffa' || isMatchmakingMode(mode)) && Array.isArray(mapIds)) {
          result[mode] = mapIds.filter((id): id is string => typeof id === 'string')
        }
      }
      if (result.ffa && !result.winter_ffa) result.winter_ffa = [...result.ffa]
      return result
    }
    return {
      ffaTab: saved.ffaTab === 'ffa' ? 'ffa' : 'winter_ffa',
      lastMode: isMatchmakingMode(saved.lastMode) ? saved.lastMode : undefined,
      playView:
        saved.playView === 'matchmaking' ||
        saved.playView === 'custom' ||
        saved.playView === 'partner'
          ? saved.playView
          : undefined,
      mapIdsByMode: readMapIds(saved.mapIdsByMode),
      seenMapIdsByMode: readMapIds(saved.seenMapIdsByMode),
      seenReviewMapIdsByMode: readMapIds(saved.seenReviewMapIdsByMode),
      tabOrder: parsePlayTabOrder(saved.tabOrder)
    }
  } catch {
    return {}
  }
}

export function saveMatchmakingPreferences(
  playerId: string | undefined,
  changes: {
    lastMode?: MatchmakingMode
    ffaTab?: 'winter_ffa' | 'ffa'
    playView?: PersistedPlayView
    mode?: MatchmakingMode | 'winter_ffa'
    mapIds?: string[]
    seenReviewMapIds?: string[]
    seenMapIds?: string[]
    /** A new tab order, or null to return to the default order. */
    tabOrder?: PlayTabId[] | null
  }
): void {
  if (!playerId) return
  try {
    const saved = readMatchmakingPreferences(playerId)
    const next: MatchmakingPreferences = {
      ffaTab: changes.ffaTab ?? saved.ffaTab,
      lastMode: changes.lastMode ?? saved.lastMode,
      playView: changes.playView ?? saved.playView,
      mapIdsByMode: { ...saved.mapIdsByMode },
      seenMapIdsByMode: { ...saved.seenMapIdsByMode },
      seenReviewMapIdsByMode: { ...saved.seenReviewMapIdsByMode },
      tabOrder:
        changes.tabOrder === null
          ? undefined
          : (parsePlayTabOrder(changes.tabOrder) ?? saved.tabOrder)
    }
    if (changes.mode && changes.mapIds) next.mapIdsByMode![changes.mode] = changes.mapIds
    if (changes.mode && changes.seenMapIds)
      next.seenMapIdsByMode![changes.mode] = changes.seenMapIds
    if (changes.mode && changes.seenReviewMapIds)
      next.seenReviewMapIdsByMode![changes.mode] = changes.seenReviewMapIds
    window.localStorage.setItem(storageKey(playerId), JSON.stringify(next))
  } catch {
    // Matchmaking remains usable when storage is unavailable.
  }
}
