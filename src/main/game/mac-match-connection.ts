import { setTimeout as delay } from 'node:timers/promises'

/** The owning region withholds manual admission for the first ten seconds of a match. */
export async function requestMacMatchConnection(
  apiUrl: string,
  matchId: string,
  token: string,
  assertCurrent: () => void
): Promise<unknown> {
  const url = new URL(
    '/matchmaking/matches/' + encodeURIComponent(matchId) + '/manual-connection',
    apiUrl
  )
  const signal = AbortSignal.timeout(20_000)
  for (let attempt = 1; attempt <= 8; attempt++) {
    assertCurrent()
    const response = await fetch(url, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token },
      redirect: 'error',
      signal
    })
    if (response.ok) return response.json()
    if (response.status === 403)
      throw new Error('This match requires the protected Windows or Linux client.')
    if (response.status === 401) throw new Error('Sign in again to connect to this match.')
    if (response.status !== 404) throw new Error('Could not authorize the macOS game connection.')
    const body = await response.json().catch(() => null)
    if (body?.error !== 'MATCH_NOT_AVAILABLE')
      throw new Error('The regional match endpoint is unavailable.')
    if (attempt < 8) await delay(2_000, undefined, { signal })
  }
  throw new Error('The match is no longer available on its game server.')
}
