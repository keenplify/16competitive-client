import { compareAutomaticNodes, type MatchmakingNode } from '../../../../shared/matchmaking'

type MatchmakingNodeWithLatency = MatchmakingNode & { latencyMs?: number | null }

export const nodeLatency = (node: MatchmakingNodeWithLatency): number | null =>
  typeof node.latencyMs === 'number' && Number.isFinite(node.latencyMs)
    ? Math.max(0, Math.round(node.latencyMs))
    : null

export const displayedPlayWindowNode = (
  nodes: MatchmakingNode[],
  selectedNodeId: string | null
): MatchmakingNode | null => {
  if (selectedNodeId) return nodes.find((node) => node.id === selectedNodeId) ?? null
  return (
    [...nodes]
      // The player's own community server counts whenever it is up, measured or not.
      .filter((node) => node.available && (node.communityPreferred || nodeLatency(node) !== null))
      .sort((left, right) =>
        compareAutomaticNodes(
          left,
          nodeLatency(left) ?? Infinity,
          right,
          nodeLatency(right) ?? Infinity
        )
      )[0] ?? null
  )
}
