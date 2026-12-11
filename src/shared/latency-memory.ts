/** How long a remembered latency keeps steadying new measurements. */
export const LATENCY_MEMORY_TTL_MS = 30 * 60_000

export type LatencyMemory = Record<string, { ms: number; at: number }>

/** The fastest sample is the closest estimate of network latency; slower ones add local delay. */
export const fastestSample = (samples: readonly number[]): number | null =>
  samples.length ? Math.round(Math.min(...samples)) : null

export const parseLatencyMemory = (raw: string | null, now: number): LatencyMemory => {
  if (!raw) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const memory: LatencyMemory = {}
    for (const [id, entry] of Object.entries(parsed as Record<string, unknown>).slice(0, 64)) {
      if (!entry || typeof entry !== 'object') continue
      const { ms, at } = entry as { ms?: unknown; at?: unknown }
      if (
        typeof ms === 'number' &&
        typeof at === 'number' &&
        Number.isFinite(ms) &&
        ms >= 0 &&
        at <= now &&
        now - at < LATENCY_MEMORY_TTL_MS
      )
        memory[id] = { ms, at }
    }
    return memory
  } catch {
    return {}
  }
}

/**
 * A page load measures latency while the browser is busy, which inflates the result. Keep the
 * best recent measurement so a refresh does not change a region's rating. An unreachable node
 * stays unmeasured, and a remembered value expires so a real change shows within the TTL.
 */
export const steadyLatency = (
  memory: LatencyMemory,
  nodeId: string,
  measured: number | null,
  now: number
): number | null => {
  if (measured === null) return null
  const remembered = memory[nodeId]
  if (remembered && remembered.ms <= measured) return remembered.ms
  memory[nodeId] = { ms: measured, at: now }
  return measured
}
