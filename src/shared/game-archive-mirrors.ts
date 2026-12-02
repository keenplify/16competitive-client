const mirrorOrigins = [
  'https://16competitive.papamo.dev',
  'https://euw.16competitive.papamo.dev',
  'https://na.16competitive.papamo.dev',
  'https://sa.16competitive.papamo.dev',
  'https://16competitive.olaguergeyming.com:2280'
] as const

export async function availableArchiveMirrors(
  archive: URL,
  sizeBytes: number,
  resolvePreferredOrigin: () => Promise<string | null>,
  signal: AbortSignal
): Promise<string[]> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const preferred = Promise.race([
    resolvePreferredOrigin()
      .then((origin) => origin && new URL(origin).origin)
      .catch(() => null),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), 5_000)
    })
  ]).finally(() => clearTimeout(timer))
  const probes = mirrorOrigins.map(async (origin) => {
    const url = new URL(archive.pathname, origin).href
    const start = performance.now()
    try {
      const response = await fetch(url, {
        method: 'HEAD',
        redirect: 'error',
        credentials: 'omit',
        signal: AbortSignal.any([signal, AbortSignal.timeout(3_000)])
      })
      if (response.ok && Number(response.headers.get('content-length')) === sizeBytes)
        return { origin, url, latency: performance.now() - start }
    } catch {
      /* Missing or unreachable archives are ineligible for this download. */
    }
    return null
  })
  const [selected, measured] = await Promise.all([preferred, Promise.all(probes)])
  signal.throwIfAborted()
  return measured
    .filter((node) => node !== null)
    .sort(
      (a, b) =>
        Number(b.origin === selected) - Number(a.origin === selected) || a.latency - b.latency
    )
    .map((node) => node.url)
}

/** Stream one pinned-size archive. A stalled response releases the caller to try the next mirror. */
export async function readGameArchiveMirror(
  url: string,
  sizeBytes: number,
  signal: AbortSignal,
  write: (chunk: Uint8Array, offset: number) => void | Promise<void>
): Promise<void> {
  const stalled = new AbortController()
  const interrupt = (): void => stalled.abort(new Error('Game download stalled.'))
  let idle = setTimeout(interrupt, 15_000)
  try {
    const response = await fetch(url, {
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.any([signal, stalled.signal])
    })
    const length = response.headers.get('content-length')
    if (!response.ok || !response.body || (length !== null && Number(length) !== sizeBytes)) {
      await response.body?.cancel()
      throw new Error('Game archive download failed.')
    }
    const reader = response.body.getReader()
    let offset = 0
    try {
      while (true) {
        signal.throwIfAborted()
        const { done, value } = await reader.read()
        if (done) break
        clearTimeout(idle)
        idle = setTimeout(interrupt, 15_000)
        if (offset + value.byteLength > sizeBytes) throw new Error('Oversized game archive.')
        await write(value, offset)
        offset += value.byteLength
      }
    } finally {
      await reader.cancel().catch(() => undefined)
      reader.releaseLock()
    }
    signal.throwIfAborted()
    if (offset !== sizeBytes) throw new Error('Game archive size verification failed.')
  } finally {
    clearTimeout(idle)
  }
}
