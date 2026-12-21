import { getSessionToken } from './auth'
import { API_BASE_URL } from './config'
import { playDemo, type DemoPlaybackHost } from './demo-playback'
import { resolvePreferredMatchmakingApiUrl, getMatchmakingNodes } from './matchmaking-regions'
import { matchmakingConnection } from './matchmaking'
import type { AdminDemoList } from '../shared/admin-demos'
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object'
const token = (): string => {
  const value = getSessionToken()
  if (!value) throw new Error('Sign in first.')
  return value
}
async function request(path: string, bearer: string): Promise<Response> {
  return fetch(new URL(path, API_BASE_URL), {
    headers: { authorization: `Bearer ${bearer}` },
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  })
}
export async function listAdminDemos(page: unknown): Promise<AdminDemoList | null> {
  if (!Number.isInteger(page) || Number(page) < 1 || Number(page) > 100000)
    throw new Error('Invalid page')
  const response = await request(`/admin/anti-cheat/recordings?page=${page}`, token())
  if (response.status === 403) return null
  if (!response.ok) throw new Error(`Could not load admin demos (${response.status}).`)
  const data: unknown = await response.json()
  if (
    !object(data) ||
    typeof data.hasMore !== 'boolean' ||
    !Array.isArray(data.recordings) ||
    data.recordings.length > 25 ||
    !data.recordings.every(
      (row) =>
        object(row) &&
        typeof row.id === 'string' &&
        uuid.test(row.id) &&
        typeof row.matchId === 'string' &&
        uuid.test(row.matchId) &&
        typeof row.username === 'string' &&
        typeof row.status === 'string' &&
        typeof row.requestedAt === 'string' &&
        (row.sizeBytes === null || typeof row.sizeBytes === 'number')
    )
  )
    throw new Error('Invalid demo list response')
  return data as unknown as AdminDemoList
}
const host: DemoPlaybackHost = {
  sessionToken: getSessionToken,
  busy: () => matchmakingConnection.isBusyForDemo(),
  matchApiUrl: () => resolvePreferredMatchmakingApiUrl(),
  regionalOrigins: async () => (await getMatchmakingNodes()).map((node) => node.publicApiUrl)
}
export async function watchAdminDemo(id: unknown): Promise<void> {
  return playDemo(id, 'admin', host)
}
export async function watchMatchDemo(id: unknown): Promise<void> {
  return playDemo(id, 'match', host)
}
