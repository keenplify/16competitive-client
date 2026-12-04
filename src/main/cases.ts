import {
  caseId,
  parseCaseShop,
  parseCasePreview,
  parseCaseBalance,
  parseCasePurchase,
  parseCases,
  parseCaseReward
} from '../shared/cases'
import { getSessionToken } from './auth'
import { matchmakingConnection } from './matchmaking'
import { resolvePreferredMatchmakingApiUrl } from './matchmaking-regions'
async function request(
  path: string,
  method: string,
  body?: unknown
): Promise<{ data: unknown; origin: string }> {
  const token = getSessionToken()
  if (!token) throw Error('UNAUTHORIZED')
  const origin =
    matchmakingConnection.getActiveApiUrl() ?? (await resolvePreferredMatchmakingApiUrl())
  if (getSessionToken() !== token) throw Error('ACCOUNT_CHANGED')
  const response = await fetch(new URL(path, origin), {
    method,
    headers: {
      authorization: 'Bearer ' + token,
      ...(body !== undefined && { 'Content-Type': 'application/json' })
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12000)
  })
  const data = await response.json()
  if (getSessionToken() !== token) throw Error('ACCOUNT_CHANGED')
  if (!response.ok)
    throw Error(
      [
        'KEY_MISSING',
        'CASE_MISSING',
        'NO_NEW_SKINS',
        'INSUFFICIENT_POINTS',
        'PRICE_CHANGED'
      ].includes(data?.error)
        ? data.error
        : 'CASE_REQUEST_FAILED'
    )
  return { data, origin }
}
export const inventoryCases = async () => {
  const { data, origin } = await request('/cases/inventory', 'GET')
  return parseCases(data, origin)
}
export const unlockCase = async (id: unknown) =>
  parseCaseReward((await request('/cases/' + caseId(id) + '/open', 'POST')).data)

export const shopCases = async () => {
  const { data, origin } = await request('/cases/shop', 'GET')
  return parseCaseShop(data, origin)
}
export async function previewCase(value: unknown) {
  const id = caseId(value)
  const { data, origin } = await request('/cases/' + id + '/preview', 'GET')
  return parseCasePreview(data, id, origin)
}
export const purchaseCase = async (id: unknown, input: unknown) =>
  parseCaseBalance(
    (await request('/cases/' + caseId(id) + '/buy', 'POST', parseCasePurchase(input))).data
  )
