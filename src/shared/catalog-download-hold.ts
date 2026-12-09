/**
 * The full skin catalog is a background download. While a match is being
 * prepared or played it must not compete with the files that match needs, so
 * each match holds the catalog between files until the match ends.
 */
export const createCatalogDownloadHold = (maxHoldMs = 2 * 60 * 60 * 1000) => {
  const holds = new Map<string, ReturnType<typeof setTimeout>>()
  let waiters: Array<() => void> = []

  const release = (matchId: string): void => {
    const timer = holds.get(matchId)
    if (timer === undefined) return
    clearTimeout(timer)
    holds.delete(matchId)
    if (holds.size > 0) return
    const resumed = waiters
    waiters = []
    for (const resume of resumed) resume()
  }

  return {
    hold(matchId: string): void {
      if (holds.has(matchId)) return
      // A missed end-of-match event must not stop catalog downloads for good.
      const timer = setTimeout(() => release(matchId), maxHoldMs)
      if (typeof timer === 'object' && 'unref' in timer) timer.unref()
      holds.set(matchId, timer)
    },
    release,
    held: (): boolean => holds.size > 0,
    /** Resolves at once when no match holds the catalog. */
    whenFree: (): Promise<void> =>
      holds.size === 0 ? Promise.resolve() : new Promise((resolve) => waiters.push(resolve))
  }
}
