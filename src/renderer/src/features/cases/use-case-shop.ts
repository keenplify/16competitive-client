import { useEffect, useState } from 'react'
import { casePrices, type CaseCurrency, type CaseKind, type CaseListing } from '../../../../shared/cases'

export type ShopCaseItem = {
  row: CaseListing
  kind: CaseKind | 'BUNDLE'
  name: string
  price: number
  currency: CaseCurrency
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
          const entries: ShopCaseItem[] = []
          const { currency, casePrice, keyPrice } = casePrices(row)
          if (casePrice !== null && keyPrice !== null) {
            entries.push({
              row,
              kind: 'BUNDLE',
              name: row.name,
              price: casePrice + keyPrice,
              currency
            })
            return entries
          }
          if (casePrice !== null)
            entries.push({ row, kind: 'CASE', name: row.name, price: casePrice, currency })
          if (keyPrice !== null)
            entries.push({ row, kind: 'KEY', name: row.keyName, price: keyPrice, currency })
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
