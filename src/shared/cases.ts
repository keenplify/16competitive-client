import { parseRewardInbox, type RewardReceipt } from './reward-inbox'
export interface CaseSkin {
  id: string
  name: string
  weaponKey: string
  pricePoints: number
}
export interface InventoryCase {
  id: string
  name: string
  keyName: string
  caseIcon?: string
  keyIcon?: string
  instanceId: string | null
  cases: number
  keys: number
  pool: CaseSkin[]
}
export interface CasesApi {
  shop(): Promise<CaseListing[]>
  buy(caseId: string, purchase: CasePurchase): Promise<number>
  inventory(): Promise<InventoryCase[]>
  open(id: string): Promise<RewardReceipt>
}
export const CASE_CHANNELS = {
  shop: 'cases:shop',
  buy: 'cases:buy',
  inventory: 'cases:inventory',
  open: 'cases:open'
} as const
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export function caseId(v: unknown): string {
  if (typeof v !== 'string' || !uuid.test(v)) throw Error('INVALID_CASE')
  return v
}
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'
const count = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const label = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 500
function iconUrl(hash: unknown, origin?: string): string | undefined {
  if (hash == null) return undefined
  if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) throw Error('INVALID_CASE_ICON')
  const path = '/cases/icons/' + hash
  return origin ? new URL(path, origin).href : path
}
export function parseCases(v: unknown, origin?: string): InventoryCase[] {
  if (!Array.isArray(v)) throw Error('INVALID_CASES')
  return v.map((c: unknown) => {
    if (
      !obj(c) ||
      !label(c.name) ||
      !label(c.keyName) ||
      !count(c.keys) ||
      !count(c.cases) ||
      !Array.isArray(c.pool) ||
      c.pool.length > 32 ||
      (c.cases === 0) !== (c.instanceId === null)
    )
      throw Error('INVALID_CASE')
    return {
      id: caseId(c.id),
      name: c.name,
      keyName: c.keyName,
      caseIcon: iconUrl(c.caseIcon, origin),
      keyIcon: iconUrl(c.keyIcon, origin),
      keys: c.keys,
      cases: c.cases,
      instanceId: c.instanceId === null ? null : caseId(c.instanceId),
      pool: c.pool.map((s: unknown) => {
        if (
          !obj(s) ||
          !label(s.name) ||
          typeof s.weaponKey !== 'string' ||
          !/^\w[\w/-]{0,99}$/.test(s.weaponKey) ||
          !count(s.pricePoints)
        )
          throw Error('INVALID_CASE_SKIN')
        return {
          id: caseId(s.id),
          name: s.name,
          weaponKey: s.weaponKey,
          pricePoints: s.pricePoints
        }
      })
    }
  })
}
export function parseCaseReward(v: unknown): RewardReceipt {
  const [r] = parseRewardInbox({ rewards: [v] }).rewards
  if (r.type !== 'SKIN' || r.amount !== 1) throw Error('INVALID_CASE_REWARD')
  return r
}
export type CaseKind = 'CASE' | 'KEY'
export interface CaseListing {
  id: string
  name: string
  keyName: string
  caseIcon?: string
  keyIcon?: string
  casePoints: number | null
  keyPoints: number | null
}
export interface CasePurchase {
  id: string
  kind: CaseKind
  price: number
}
const validPrice = (p: unknown): p is number => count(p) && p > 0 && p <= 2147483647
export function parseCaseShop(value: unknown, origin?: string): CaseListing[] {
  if (!Array.isArray(value)) throw Error('INVALID_CASE_SHOP')
  return value.map((v: unknown) => {
    if (
      !obj(v) ||
      !label(v.name) ||
      !label(v.keyName) ||
      !(v.casePoints === null || validPrice(v.casePoints)) ||
      !(v.keyPoints === null || validPrice(v.keyPoints))
    )
      throw Error('INVALID_CASE_LISTING')
    return {
      id: caseId(v.id),
      name: v.name,
      keyName: v.keyName,
      caseIcon: iconUrl(v.caseIcon, origin),
      keyIcon: iconUrl(v.keyIcon, origin),
      casePoints: v.casePoints,
      keyPoints: v.keyPoints
    }
  })
}
export function parseCasePurchase(v: unknown): CasePurchase {
  if (!obj(v) || (v.kind !== 'CASE' && v.kind !== 'KEY') || !validPrice(v.price))
    throw Error('INVALID_CASE_PURCHASE')
  return { id: caseId(v.id), kind: v.kind, price: v.price }
}
export function parseCaseBalance(v: unknown): number {
  if (!obj(v) || !count(v.points)) throw Error('INVALID_CASE_BALANCE')
  return v.points
}
