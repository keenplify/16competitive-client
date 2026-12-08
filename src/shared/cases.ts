import { stickerImagePath } from './stickers'
import { parseRewardInbox, validStickerTier, type RewardReceipt } from './reward-inbox'
export interface CaseSkin {
  owned?: boolean
  id: string
  name: string
  weaponKey: string
  pricePoints: number
}
export interface CaseSticker {
  ownedCount?: number
  owned?: boolean
  id: string
  name: string
  imagePath: string
  stickerTier: number
}
export type CasePrize = CaseSkin | CaseSticker
export interface InventoryCase {
  capsuleShell?: string
  capsuleLocked?: boolean
  capsule?: boolean
  id: string
  name: string
  keyName: string
  emblemIcon?: string
  stickerCover?: string
  caseIcon?: string
  keyIcon?: string
  matchingKeys?: number
  instanceId: string | null
  cases: number
  keys: number
  pool: CasePrize[]
}
export interface CasesApi {
  preview(id: string): Promise<InventoryCase>
  shop(): Promise<CaseListing[]>
  buy(caseId: string, purchase: CasePurchase): Promise<CaseBalance>
  inventory(): Promise<InventoryCase[]>
  open(id: string): Promise<RewardReceipt>
}
export const CASE_CHANNELS = {
  preview: 'cases:preview',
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
      (c.capsuleLocked !== undefined && typeof c.capsuleLocked !== 'boolean') ||
      (c.capsule !== undefined && typeof c.capsule !== 'boolean') ||
      !count(c.keys) ||
      (c.matchingKeys !== undefined && !count(c.matchingKeys)) ||
      !count(c.cases) ||
      !Array.isArray(c.pool) ||
      c.pool.length > (c.capsule === true ? 128 : 32) ||
      (c.cases === 0) !== (c.instanceId === null)
    )
      throw Error('INVALID_CASE')
    return {
      id: caseId(c.id),
      capsule:
        c.capsule ?? (c.pool.length > 0 && c.pool.every((s) => obj(s) && s.type === 'STICKER')),
      name: c.name,
      keyName: c.keyName,
      stickerCover: c.stickerCover == null ? undefined : stickerImagePath(c.stickerCover),
      capsuleLocked: c.capsuleLocked === true,
      capsuleShell: iconUrl(c.capsuleShell, origin),
      emblemIcon: iconUrl(c.emblemIcon, origin),
      caseIcon: iconUrl(c.caseIcon, origin),
      keyIcon: iconUrl(c.keyIcon, origin),
      keys: c.keys,
      matchingKeys: c.matchingKeys ?? c.keys,
      cases: c.cases,
      instanceId: c.instanceId === null ? null : caseId(c.instanceId),
      pool: c.pool.map((s: unknown) => {
        if (obj(s) && s.owned !== undefined && typeof s.owned !== 'boolean')
          throw Error('INVALID_CASE_PRIZE')
        const ownership = obj(s) && s.owned === true ? { owned: true } : {}
        if (obj(s) && s.type === 'STICKER') {
          if (
            typeof s.id !== 'string' ||
            !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(s.id) ||
            !label(s.name) ||
            !validStickerTier(s.stickerTier) ||
            (s.ownedCount !== undefined && !count(s.ownedCount))
          )
            throw Error('INVALID_CASE_STICKER')
          return {
            id: s.id,
            ...ownership,
            ...(s.ownedCount !== undefined && { ownedCount: s.ownedCount, owned: s.ownedCount > 0 }),
            name: s.name,
            imagePath: stickerImagePath(s.imagePath),
            stickerTier: s.stickerTier
          }
        }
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
          ...ownership,
          name: s.name,
          weaponKey: s.weaponKey,
          pricePoints: s.pricePoints
        }
      })
    }
  })
}
export function parseCasePreview(value: unknown, id: string, origin?: string): InventoryCase {
  const [item] = parseCases([value], origin)
  if (item.id !== id) throw Error('INVALID_CASE_PREVIEW')
  return item
}
export function parseCaseReward(v: unknown): RewardReceipt {
  const [r] = parseRewardInbox({ rewards: [v] }).rewards
  if (
    r.type === 'STICKER' &&
    (!r.imagePath ||
      !r.name ||
      !validStickerTier(r.stickerTier) ||
      !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(r.itemId))
  )
    throw Error('INVALID_CASE_STICKER')
  if ((r.type !== 'SKIN' && r.type !== 'STICKER') || r.amount !== 1)
    throw Error('INVALID_CASE_REWARD')
  return r
}
export type CaseKind = 'CASE' | 'KEY'
export interface CaseListing {
  capsuleShell?: string
  capsuleLocked?: boolean
  capsule?: boolean
  stickerCase?: boolean
  id: string
  name: string
  keyName: string
  emblemIcon?: string
  stickerCover?: string
  caseIcon?: string
  keyIcon?: string
  casePoints: number | null
  keyPoints: number | null
  /** P Cash prices, set instead of Points in a P Cash-only community shop. */
  casePCash: number | null
  keyPCash: number | null
}
export type CaseCurrency = 'POINTS' | 'P_CASH'
export interface CaseBalance {
  points: number
  /** Present after a P Cash purchase. */
  pCash?: number
}
export const MAX_CASE_QUANTITY = 100
export interface CasePurchase {
  quantity?: number
  id: string
  kind: CaseKind | 'BUNDLE'
  price: number
  currency?: CaseCurrency
}
const validPrice = (p: unknown): p is number => count(p) && p <= 2147483647
export function parseCaseShop(value: unknown, origin?: string): CaseListing[] {
  if (!Array.isArray(value)) throw Error('INVALID_CASE_SHOP')
  return value.map((v: unknown) => {
    if (
      !obj(v) ||
      !label(v.name) ||
      !label(v.keyName) ||
      (v.capsuleLocked !== undefined && typeof v.capsuleLocked !== 'boolean') ||
      (v.capsule !== undefined && typeof v.capsule !== 'boolean') ||
      (v.stickerCase !== undefined && typeof v.stickerCase !== 'boolean') ||
      !(v.casePoints === null || validPrice(v.casePoints)) ||
      !(v.keyPoints === null || validPrice(v.keyPoints)) ||
      !(v.casePCash == null || validPrice(v.casePCash)) ||
      !(v.keyPCash == null || validPrice(v.keyPCash))
    )
      throw Error('INVALID_CASE_LISTING')
    return {
      id: caseId(v.id),
      capsule: v.capsule ?? (v.stickerCase === true && v.stickerCover != null),
      name: v.name,
      keyName: v.keyName,
      stickerCover: v.stickerCover == null ? undefined : stickerImagePath(v.stickerCover),
      capsuleLocked: v.capsuleLocked === true,
      capsuleShell: iconUrl(v.capsuleShell, origin),
      emblemIcon: iconUrl(v.emblemIcon, origin),
      caseIcon: iconUrl(v.caseIcon, origin),
      keyIcon: iconUrl(v.keyIcon, origin),
      stickerCase: v.stickerCase === true,
      casePoints: v.casePoints,
      keyPoints: v.keyPoints,
      casePCash: v.casePCash ?? null,
      keyPCash: v.keyPCash ?? null
    }
  })
}
export function parseCasePurchase(v: unknown): CasePurchase {
  if (
    !obj(v) ||
    (v.kind !== 'CASE' && v.kind !== 'KEY' && v.kind !== 'BUNDLE') ||
    (v.quantity !== undefined && (!count(v.quantity) || v.quantity < 1 || v.quantity > MAX_CASE_QUANTITY)) ||
    !validPrice(v.price) ||
    (v.currency !== undefined && v.currency !== 'POINTS' && v.currency !== 'P_CASH')
  )
    throw Error('INVALID_CASE_PURCHASE')
  return {
    id: caseId(v.id),
    kind: v.kind,
    ...(v.quantity === undefined ? {} : { quantity: v.quantity }),
    price: v.price,
    ...(v.currency === undefined ? {} : { currency: v.currency })
  }
}
export function parseCaseBalance(v: unknown): CaseBalance {
  if (!obj(v) || !count(v.points) || (v.pCash !== undefined && !count(v.pCash)))
    throw Error('INVALID_CASE_BALANCE')
  return { points: v.points, ...(v.pCash === undefined ? {} : { pCash: v.pCash }) }
}

export interface CasePrices {
  currency: CaseCurrency
  casePrice: number | null
  keyPrice: number | null
}

/**
 * The prices a listing is sold at, P Cash first. A regular shop sends Points
 * only, a P Cash-only community shop P Cash only, and a community with a
 * Points multiplier both. Never empty, so callers can rely on the first entry.
 */
export function casePrices(row: CaseListing): CasePrices[] {
  const points: CasePrices = {
    currency: 'POINTS',
    casePrice: row.casePoints,
    keyPrice: row.keyPoints
  }
  const cash: CasePrices = { currency: 'P_CASH', casePrice: row.casePCash, keyPrice: row.keyPCash }
  const offered = [cash, points].filter(
    (prices) => prices.casePrice !== null || prices.keyPrice !== null
  )
  return offered.length ? offered : [points]
}

export function isKeylessCapsule(item: { capsule?: boolean; capsuleLocked?: boolean }) {
  return item.capsule === true && item.capsuleLocked !== true
}
