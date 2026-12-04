import { useRef, useState } from 'react'
import { ShoppingCart, LockKeyhole } from 'lucide-react'
import { CurrencyAmount } from '../../components/CurrencyIcon'
import { StoreItemCard } from '../skins/StoreItemCard'
import { useTranslation } from '../i18n/i18n'
import strings from './text.json'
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
  const labels = strings[useTranslation().language]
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
    <StoreItemCard key={row.id + kind}>
      <div className="relative mb-4 grid h-40 place-items-center border border-white/10 bg-[radial-gradient(circle_at_center,_rgba(14,116,144,0.18),_transparent_72%)]">
        <CaseIcon kind={kind} item={row} className="h-32 w-full object-contain" />
        {kind === 'CASE' && (
          <LockKeyhole
            aria-label={labels.open}
            className="absolute right-3 top-3 size-6 bg-black/65 p-1 text-neutral-200"
          />
        )}
      </div>
      <p className="text-xs font-bold tracking-[0.16em] text-sky-400 uppercase">
        {t(kind === 'CASE' ? 'cases' : 'keys')}
      </p>
      <h3 className="mt-2 text-xl font-semibold">{name}</h3>
      <p className="mt-3 flex-1 text-sm text-neutral-400">
        {(kind === 'CASE' ? labels.matchingKey : labels.matchingCase).replace(
          '{{name}}',
          kind === 'CASE' ? row.keyName : row.name
        )}
      </p>
      <div className="mt-5 flex items-end justify-between gap-3">
        <CurrencyAmount
          currency="POINTS"
          amount={price}
          className="font-semibold text-white"
          iconClassName="size-5"
        />
        <Button
          variant="secondary"
          className="size-10 px-0"
          disabled={busy}
          aria-label={t('buy') + ' · ' + name}
          title={t('buy') + ' · ' + name}
          onClick={() => void buy(row, kind, price)}
        >
          <ShoppingCart className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </StoreItemCard>
  ))
  if (!failed && !cards.length) return null
  return (
    <section className="mb-6">
      <h2 className="mb-3 text-lg font-semibold">
        {t('cases')} / {t('keys')}
      </h2>
      {failed && <Button onClick={() => retry()}>{t('retry')}</Button>}
      <div className="shop-skins-grid grid gap-4 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 min-[1800px]:grid-cols-5">
        {cards}
      </div>
    </section>
  )
}
