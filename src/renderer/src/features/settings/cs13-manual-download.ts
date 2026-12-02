import distribution from '../../../../../resources/cs13-setup/distribution.json'
import {
  availableArchiveMirrors,
  readGameArchiveMirror
} from '../../../../shared/game-archive-mirrors'

export async function downloadManualCs13(signal: AbortSignal): Promise<void> {
  const urls = await availableArchiveMirrors(
    new URL(distribution.url),
    distribution.sizeBytes,
    async () => {
      const [nodes, preferences] = await Promise.all([
        window.api.matchmaking.getNodes(),
        window.api.matchmaking.getPreferences()
      ])
      return (
        nodes.find((node) => node.id === preferences.selectedNodeId && node.available)
          ?.publicApiUrl ?? null
      )
    },
    signal
  )
  if (!urls.length) throw new Error('No CS 1.3 archive mirror is available.')
  const bytes = new Uint8Array(distribution.sizeBytes)
  for (const url of urls) {
    try {
      await readGameArchiveMirror(url, bytes.length, signal, (chunk, offset) =>
        bytes.set(chunk, offset)
      )
    } catch {
      signal.throwIfAborted()
      continue
    }
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    signal.throwIfAborted()
    if (
      Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('') !==
      distribution.sha256
    )
      continue
    const href = URL.createObjectURL(new Blob([bytes], { type: 'application/zip' }))
    try {
      const link = document.createElement('a')
      link.href = href
      link.download = 'CS-1.3.zip'
      link.click()
    } finally {
      setTimeout(() => URL.revokeObjectURL(href), 60_000)
    }
    return
  }
  throw new Error('Unable to download a verified CS 1.3 archive.')
}
