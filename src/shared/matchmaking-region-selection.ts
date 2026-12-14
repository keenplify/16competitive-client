import { compareAutomaticNodes, type MatchmakingNode } from './matchmaking.ts'

export const HIGH_PING_THRESHOLD_MS = 300

const usableLatency = (node: MatchmakingNode): number | null =>
  typeof node.latencyMs === 'number' && Number.isFinite(node.latencyMs) && node.latencyMs >= 0
    ? node.latencyMs
    : null

export function nearbyMatchmakingNodes(nodes: MatchmakingNode[]): MatchmakingNode[] {
  return nodes
    .filter((node) => {
      if (!node.available) return false
      // The player's own community server is a candidate whenever it is up, whatever its ping
      // and even when its ping could not be measured.
      if (node.communityPreferred) return true
      const latency = usableLatency(node)
      return latency !== null && latency < HIGH_PING_THRESHOLD_MS
    })
    .sort((a, b) =>
      compareAutomaticNodes(a, usableLatency(a) ?? Infinity, b, usableLatency(b) ?? Infinity)
    )
}

export function matchmakingRegionSelection(
  nodes: MatchmakingNode[],
  selectedNodeId: string | null,
  allowRegionExpansion: boolean
): { preferredNode: MatchmakingNode | undefined; eligibleRegions: string[]; nearby: boolean } {
  const available = nearbyMatchmakingNodes(nodes)
  const selected = selectedNodeId ? available.find((node) => node.id === selectedNodeId) : undefined
  // A manual region must never silently become a different continent during a restart.
  const preferredNode = selectedNodeId ? selected : available[0]
  const nearby = !selectedNodeId || allowRegionExpansion
  return {
    preferredNode,
    nearby,
    eligibleRegions: [
      ...new Set(
        (preferredNode ? (nearby ? [preferredNode, ...available] : [preferredNode]) : []).map(
          (node) => node.region
        )
      )
    ]
  }
}
