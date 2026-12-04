import { useRef, useState } from 'react'
import { toast } from 'react-toastify'
import type { CaseKind, CaseListing } from '../../../../shared/cases'
import { Button } from '../../components/ui/Button'
import { useAuthStore } from '../auth/auth.store'
import { useInventoryText } from '../inventory/inventory-i18n'
import { CaseIcon } from './CaseIcon'

import type { ShopCaseItem } from './use-case-shop'

export function CaseShop({
  items,
  failed,
  retry
}: {
  items: ShopCaseItem[]
  failed: boolean
  retry: () => void
}) {
  const t = useInventoryText()
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const requests = useRef(new Map<string, string>())
  async function buy(row: CaseListing, kind: CaseKind, price: number) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    const owner = useAuthStore.getState().session?.player.id
    const key = [row.id, kind, price].join('/')
    const id = requests.current.get(key) ?? crypto.randomUUID()
    requests.current.set(key, id)
    const feedback = toast.loading(t('pending'))
    try {
      const points = await window.api.cases.buy(row.id, { id, kind, price })
      requests.current.delete(key)
      if (owner === useAuthStore.getState().session?.player.id)
        useAuthStore.getState().setPoints(points)
      toast.update(feedback, {
        render: t('done'),
        type: 'success',
        isLoading: false,
        autoClose: 2500
      })
    } catch (error) {
      const changed = String(error).includes('PRICE_CHANGED')
      if (changed) retry()
      toast.update(feedback, {
        render: t(
          changed ? 'changed' : String(error).includes('INSUFFICIENT_POINTS') ? 'funds' : 'error'
        ),
        type: 'error',
        isLoading: false,
        autoClose: 5000
      })
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  const cards = items.map(({ row, kind, name, price }) => (
    <article
      key={row.id + kind}
      className="case-shop-card border border-white/15 bg-neutral-900 p-3"
    >
      <CaseIcon kind={kind} item={row} className="h-24 w-full object-contain" />
      <h3 className="my-2 font-semibold">{name}</h3>
      <p>
        {price.toLocaleString()} {t('points')}
      </p>
      <Button className="mt-2" disabled={busy} onClick={() => void buy(row, kind, price)}>
        {t('buy')}
      </Button>
    </article>
  ))
  if (!failed && !cards.length) return null
  return (
    <section className="mb-6">
      <h2 className="mb-3 text-lg font-semibold">
        {t('cases')} / {t('keys')}
      </h2>
      {failed && <Button onClick={() => retry()}>{t('retry')}</Button>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards}</div>
    </section>
  )
}
