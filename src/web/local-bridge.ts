/** Loopback access starts only after a verified helper handoff. A failed fetch
 * suspends background traffic until the player explicitly reconnects, so a
 * dismissed browser device-access prompt is not immediately requested again.
 */
export class LocalBridge {
  private enabled = false

  isAuthorized(): boolean {
    return this.enabled
  }

  authorize(): void {
    this.enabled = true
  }

  async isRunning(channel: { port: number; token: string }): Promise<boolean> {
    if (!this.enabled) return false
    try {
      const response = await this.request(`http://127.0.0.1:${channel.port}/settings`, {
        method: 'POST',
        headers: { authorization: `Bearer ${channel.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'bridgeReady' }),
        signal: AbortSignal.timeout(1200),
        credentials: 'omit',
        redirect: 'error'
      })
      if (!response.ok) return false
      const value: unknown = await response.json()
      return !!value && typeof value === 'object' && 'bridgeReady' in value && value.bridgeReady === true
    } catch {
      // An idle bridge may have exited. Fall back to a full protocol handoff.
      return false
    }
  }

  async request(url: string, init: RequestInit): Promise<Response> {
    if (!this.enabled) throw new Error('Native helper bridge unavailable')
    try {
      return await fetch(url, init)
    } catch (error) {
      // Closing the voice stream is ordinary lifecycle cleanup.
      if (!init.signal?.aborted) this.enabled = false
      throw error
    }
  }
}
