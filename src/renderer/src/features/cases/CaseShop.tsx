import { isKeylessCapsule } from '../../../../shared/cases'
import { useStore } from 'zustand'
import { createCaseStore } from './case-store'
import { CaseOpening } from './CaseOpening'
import { useRef, useState } from 'react'
import { ShoppingCart, LockKeyhole } from 'lucide-react'
import { CurrencyAmount } from '../../components/CurrencyIcon'
import { PurchaseConfirmModal } from '../skins/PurchaseConfirmModal'
import { StoreItemCard } from '../skins/StoreItemCard'
import { useTranslation } from '../i18n/i18n'
import strings from './text.json'
import { toast } from 'react-toastify'
import type { CaseListing } from '../../../../shared/cases'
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
  const [cases] = useState(createCaseStore)
  const view = useStore(cases.store, (state) => state.view)
  async function inspect(id: string) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      cases.inspect(await window.api.cases.preview(id))
    } catch {
      toast.error(labels.loadFailed, { autoClose: 3500 })
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  const [confirmation, setConfirmation] = useState<ShopCaseItem | null>(null)
  const balance = useAuthStore((state) => state.session?.player.points ?? 0)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const requests = useRef(new Map<string, string>())
  async function buy(row: CaseListing, kind: ShopCaseItem['kind'], price: number) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    const originalView = cases.store.getState().view
    const owner = useAuthStore.getState().session?.player.id
    const key = [row.id, kind, price].join('/')
    const id = requests.current.get(key) ?? crypto.randomUUID()
    requests.current.set(key, id)
    const feedback = toast.loading(t('pending'))
    try {
      const points = await window.api.cases.buy(row.id, { id, kind, price })
      requests.current.delete(key)
      setConfirmation(null)
      if (owner === useAuthStore.getState().session?.player.id)
        useAuthStore.getState().setPoints(points)
      toast.update(feedback, {
        render: t('done'),
        type: 'success',
        isLoading: false,
        autoClose: 2500
      })
      if (originalView?.item.id === row.id && cases.store.getState().view === originalView) {
        try {
          const refreshed = await window.api.cases.preview(row.id)
          if (cases.store.getState().view === originalView) cases.inspect(refreshed)
        } catch {
          if (cases.store.getState().view === originalView) {
            cases.close()
            toast.error(labels.loadFailed)
          }
        }
      }
    } catch (error) {
      const changed = String(error).includes('PRICE_CHANGED')
      if (changed) {
        setConfirmation(null)
        retry()
      }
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
    <StoreItemCard key={row.id + kind} className="relative">
      <button
        type="button"
        className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
        aria-label={labels.view + ' · ' + name}
        title={labels.contents}
        disabled={busy}
        onClick={() => void inspect(row.id)}
      />
      <div className="relative mb-4 grid h-40 place-items-center border border-white/10 bg-[radial-gradient(circle_at_center,_rgba(14,116,144,0.18),_transparent_72%)]">
        <div className="relative grid h-32 w-44 max-w-full place-items-center">
          <CaseIcon
            kind={kind === 'KEY' ? 'KEY' : 'CASE'}
            item={row}
            className="h-full w-full object-contain"
          />
          {kind === 'BUNDLE' && (
            <CaseIcon
              kind="KEY"
              item={row}
              className="absolute -right-1 bottom-0 h-14 w-16 object-contain drop-shadow-md"
            />
          )}
        </div>
        {kind !== 'KEY' && (
          <LockKeyhole
            aria-label={isKeylessCapsule(row) ? labels.openCapsule : labels.open}
            className="absolute right-3 top-3 size-6 bg-black/65 p-1 text-neutral-200"
          />
        )}
      </div>
      <p className="text-xs font-bold tracking-[0.16em] text-sky-400 uppercase">
        {kind === 'BUNDLE' ? labels.bundle : t(kind === 'CASE' ? 'cases' : 'keys')}
      </p>
      <h3 className="mt-2 text-xl font-semibold">{name}</h3>
      <p className="mt-3 flex-1 text-sm text-neutral-400">
        {(isKeylessCapsule(row)
          ? labels.noKey
          : kind === 'BUNDLE'
            ? labels.includesKey
            : kind === 'CASE'
              ? labels.matchingKey
              : labels.matchingCase
        ).replace('{{name}}', kind === 'KEY' ? row.name : row.keyName)}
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
          className="relative z-20 size-10 px-0"
          disabled={busy}
          aria-label={t('buy') + ' · ' + name}
          title={t('buy') + ' · ' + name}
          onClick={() => setConfirmation({ row, kind, name, price })}
        >
          <ShoppingCart className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </StoreItemCard>
  ))
  let offer = view && items.find((item) => item.row.id === view.item.id)
  if (view && offer?.kind === 'BUNDLE' && view.item.capsuleLocked) {
    const { row } = offer
    const hasKey = (view.item.matchingKeys ?? view.item.keys) > 0
    if (view.item.instanceId && !hasKey && row.keyPoints !== null)
      offer = { row, kind: 'KEY', name: row.keyName, price: row.keyPoints }
    else if (!view.item.instanceId && hasKey && row.casePoints !== null)
      offer = { row, kind: 'CASE', name: row.name, price: row.casePoints }
  }
  const checkout = view && offer && (
    <Button
      disabled={busy}
      variant={
        view.item.instanceId &&
        (isKeylessCapsule(view.item) || (view.item.matchingKeys ?? view.item.keys))
          ? 'secondary'
          : 'primary'
      }
      onClick={() => setConfirmation(offer)}
    >
      <ShoppingCart size={16} aria-hidden />
      {offer.kind === 'BUNDLE' ? labels.buyBundle : t('buy') + ' · ' + offer.name}
      <CurrencyAmount currency="POINTS" amount={offer.price} iconClassName="size-4" />
    </Button>
  )
  if (!failed && !cards.length && !view) return null
  return (
    <section className="mb-6">
      {view && <CaseOpening cases={cases} checkout={checkout} buying={busy} />}
      {confirmation && (
        <PurchaseConfirmModal
          name={confirmation.name}
          description={
            confirmation.kind === 'BUNDLE'
              ? labels.includesKey.replace('{{name}}', confirmation.row.keyName)
              : undefined
          }
          options={[{ currency: 'POINTS', amount: confirmation.price, balance }]}
          busy={busy}
          onClose={() => {
            if (!pending.current) setConfirmation(null)
          }}
          onConfirm={() => void buy(confirmation.row, confirmation.kind, confirmation.price)}
        />
      )}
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
