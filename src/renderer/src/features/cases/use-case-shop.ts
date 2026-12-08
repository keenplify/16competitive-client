import { useEffect, useState } from 'react'
import {
  casePrices,
  type CaseCurrency,
  type CaseKind,
  type CaseListing,
  type CasePrices
} from '../../../../shared/cases'

export type ShopCaseItem = {
  row: CaseListing
  kind: CaseKind | 'BUNDLE'
  name: string
  /** One entry per currency the item can be bought with, preferred first. */
  offers: CaseOffer[]
}
export type CaseOffer = { currency: CaseCurrency; price: number }

type Kind = ShopCaseItem['kind']
const priceOf = (prices: CasePrices, kind: Kind): number | null =>
  kind === 'BUNDLE'
    ? prices.casePrice !== null && prices.keyPrice !== null
      ? prices.casePrice + prices.keyPrice
      : null
    : kind === 'CASE'
      ? prices.casePrice
      : prices.keyPrice

/** Every currency a listing sells this kind for. Empty when it is not sold. */
export function caseOffers(row: CaseListing, kind: Kind): CaseOffer[] {
  return casePrices(row).flatMap((prices) => {
    const price = priceOf(prices, kind)
    return price === null ? [] : [{ currency: prices.currency, price }]
  })
}

export function useCaseShop(owner: string | null) {
  const [revision, setRevision] = useState(0)
  const [catalog, setCatalog] = useState<{
    owner: string
    items: ShopCaseItem[]
    failed: boolean
  }>()
  useEffect(() => {
    if (!owner) return
    let active = true
    void window.api.cases
      .shop()
      .then((rows) => {
        const items = rows.flatMap((row) => {
          const bundle = caseOffers(row, 'BUNDLE')
          if (bundle.length) return [{ row, kind: 'BUNDLE' as const, name: row.name, offers: bundle }]
          const entries: ShopCaseItem[] = []
          const box = caseOffers(row, 'CASE')
          const key = caseOffers(row, 'KEY')
          if (box.length) entries.push({ row, kind: 'CASE', name: row.name, offers: box })
          if (key.length) entries.push({ row, kind: 'KEY', name: row.keyName, offers: key })
          return entries
        })
        if (active) setCatalog({ owner, items, failed: false })
      })
      .catch(() => {
        if (active) setCatalog({ owner, items: [], failed: true })
      })
    return () => {
      active = false
    }
  }, [owner, revision])
  const current = catalog?.owner === owner ? catalog : undefined
  return {
    items: current?.items ?? [],
    ready: !!current && !current.failed,
    failed: !!current?.failed,
    retry: () => setRevision((r) => r + 1)
  }
}
