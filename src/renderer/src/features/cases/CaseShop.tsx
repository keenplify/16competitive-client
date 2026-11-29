import { useEffect, useRef, useState } from 'react'
import { toast } from 'react-toastify'
import type { CaseKind, CaseListing } from '../../../../shared/cases'
import { Button } from '../../components/ui/Button'
import { useAuthStore } from '../auth/auth.store'
import { useInventoryText } from '../inventory/inventory-i18n'
import caseImage from './media/case-preview.png'
import keyImage from './media/case-key.png'

export function CaseShop({ search }: { search: string }) {
  const t = useInventoryText()
  const [list, setList] = useState<CaseListing[]>([])
  const [failed, setFailed] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const requests = useRef(new Map<string, string>())
  useEffect(() => {
    let active = true
    void window.api.cases
      .shop()
      .then((rows) => {
        if (active) {
          setList(rows)
          setFailed(false)
        }
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [refresh])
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
      if (changed) setRefresh((n) => n + 1)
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
  const query = search.trim().toLocaleLowerCase()
  const cards = list.flatMap((row) =>
    (['CASE', 'KEY'] as const).flatMap((kind) => {
      const name = kind === 'CASE' ? row.name : row.keyName
      const price = kind === 'CASE' ? row.casePoints : row.keyPoints
      if (!name.toLocaleLowerCase().includes(query) || price === null) return []
      return [
        <article
          key={row.id + kind}
          className="case-shop-card border border-white/15 bg-neutral-900 p-3"
        >
          <img
            src={kind === 'CASE' ? caseImage : keyImage}
            alt=""
            className="h-24 w-full object-contain"
          />
          <h3 className="my-2 font-semibold">{name}</h3>
          <p>
            {price.toLocaleString()} {t('points')}
          </p>
          <Button className="mt-2" disabled={busy} onClick={() => void buy(row, kind, price)}>
            {t('buy')}
          </Button>
        </article>
      ]
    })
  )
  if (!failed && !cards.length) return null
  return (
    <section className="mb-6">
      <h2 className="mb-3 text-lg font-semibold">
        {t('cases')} / {t('keys')}
      </h2>
      {failed && <Button onClick={() => setRefresh((n) => n + 1)}>{t('retry')}</Button>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards}</div>
    </section>
  )
}
