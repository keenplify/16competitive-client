import { useEffect, useState } from 'react'
import type { CaseKind, CaseListing } from '../../../../shared/cases'

export type ShopCaseItem = {
  row: CaseListing
  kind: CaseKind | 'BUNDLE'
  name: string
  price: number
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
          if (row.casePoints !== null && row.keyPoints !== null) {
            entries.push({
              row,
              kind: 'BUNDLE',
              name: row.name,
              price: row.casePoints + row.keyPoints
            })
            return entries
          }
          if (row.casePoints !== null)
            entries.push({ row, kind: 'CASE', name: row.name, price: row.casePoints })
          if (row.keyPoints !== null)
            entries.push({ row, kind: 'KEY', name: row.keyName, price: row.keyPoints })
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
