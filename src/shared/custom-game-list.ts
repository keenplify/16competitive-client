import type { CustomGameRoom } from './custom-games'
import type { CustomGameBetting } from './custom-game-bets'
import type { MatchmakingNode } from './matchmaking'

export const CUSTOM_GAME_LIST_UNAVAILABLE = 'customGames.listUnavailable'

export function registeredRoomOrigin(nodes: MatchmakingNode[], requested: string): string {
  const origin = new URL(requested).origin
  // A room still needs its registered API after its match takes the last slot.
  if (!nodes.some((node) => new URL(node.publicApiUrl).origin === origin)) {
    throw new Error('The custom game server is unavailable')
  }
  return origin
}

export interface CustomGameListResponse {
  rooms: CustomGameRoom[]
  /** The player's community betting config; identical across nodes. */
  betting: CustomGameBetting | null
}

/**
 * Browse every region at once. Rooms on the selected server come first, then the
 * other servers' rooms from the lowest ping to the highest; unmeasured servers are last.
 */
export async function loadCustomGameList(
  nodes: MatchmakingNode[],
  selectedNodeId: string | null | undefined,
  load: (node: MatchmakingNode) => Promise<CustomGameListResponse>
): Promise<CustomGameListResponse> {
  const latency = (node: MatchmakingNode): number =>
    typeof node.latencyMs === 'number' && Number.isFinite(node.latencyMs)
      ? node.latencyMs
      : Infinity
  const ordered = [...nodes].sort(
    (left, right) =>
      Number(right.id === selectedNodeId) - Number(left.id === selectedNodeId) ||
      latency(left) - latency(right)
  )
  // An empty room list is a successful response. Capacity does not prevent browsing.
  const results = await Promise.allSettled(ordered.map(load))
  results.forEach((result, index) => {
    if (result.status === 'rejected')
      console.warn('[CustomGames] list request failed', {
        nodeId: ordered[index].id,
        error: result.reason
      })
  })
  const successful = results.filter(
    (result): result is PromiseFulfilledResult<CustomGameListResponse> =>
      result.status === 'fulfilled'
  )
  if (successful.length === 0) throw new Error(CUSTOM_GAME_LIST_UNAVAILABLE)
  const rank = new Map(ordered.map((node, index) => [node.id, index]))
  const position = (room: CustomGameRoom): number => rank.get(room.hostNodeId) ?? ordered.length
  const rooms = [
    ...new Map(
      successful.flatMap(({ value }) => value.rooms).map((room) => [room.id, room])
    ).values()
  ]
  return {
    // The sort is stable, so each server keeps the order its API returned.
    rooms: rooms.sort((left, right) => position(left) - position(right)),
    betting: successful.find(({ value }) => value.betting !== null)?.value.betting ?? null
  }
}
