import { MAX_CASE_QUANTITY, isKeylessCapsule } from '../../../../shared/cases'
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
import { Button } from '../../components/ui/Button'
import { useAuthStore } from '../auth/auth.store'
import { usePaymentsStore } from '../skins/payments.store'
import { useInventoryText } from '../inventory/inventory-i18n'
import { CaseIcon } from './CaseIcon'

import { caseOffers, type CaseOffer, type ShopCaseItem } from './use-case-shop'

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
  const cash = usePaymentsStore((state) => state.snapshot?.pCash)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const requests = useRef(new Map<string, string>())
  async function buy(
    { row, kind }: ShopCaseItem,
    { currency, price }: CaseOffer,
    quantity: number
  ) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    const originalView = cases.store.getState().view
    const owner = useAuthStore.getState().session?.player.id
    const key = [owner, row.id, kind, currency, price, quantity].join('/')
    const id = requests.current.get(key) ?? crypto.randomUUID()
    requests.current.set(key, id)
    const feedback = toast.loading(t('pending'))
    try {
      const result = await window.api.cases.buy(row.id, {
        id,
        kind,
        price: price * quantity,
        quantity,
        // Points purchases keep the original request shape for older servers.
        ...(currency === 'P_CASH' ? { currency } : {})
      })
      requests.current.delete(key)
      setConfirmation(null)
      if (owner === useAuthStore.getState().session?.player.id) {
        useAuthStore.getState().setPoints(result.points)
        const { pCash } = result
        if (pCash !== undefined)
          usePaymentsStore.setState((state) => ({
            snapshot: state.snapshot ? { ...state.snapshot, pCash } : null
          }))
      }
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
          changed ? 'changed' : /INSUFFICIENT_(POINTS|P_CASH)/.test(String(error)) ? 'funds' : 'error'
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
  const cards = items.map(({ row, kind, name, offers }) => (
    <StoreItemCard key={row.id + kind} className="relative">
      <button
        type="button"
        className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-400"
        aria-label={labels.view + ' · ' + name}
        title={labels.contents}
        disabled={busy}
        onClick={() => void inspect(row.id)}
      />
      <div className="relative mb-4 grid h-48 place-items-center border border-white/10 bg-[radial-gradient(circle_at_center,_rgba(14,116,144,0.18),_transparent_72%)] p-2">
        <div
          className={
            row.capsule && kind !== 'KEY'
              ? 'relative size-40 max-w-full'
              : 'relative grid h-40 w-56 max-w-full place-items-center'
          }
        >
          <CaseIcon
            kind={kind === 'KEY' ? 'KEY' : 'CASE'}
            item={row}
            className="h-full w-full object-contain"
          />
          {kind === 'BUNDLE' && (
            <CaseIcon
              kind="KEY"
              item={row}
              className={
                row.capsule
                  ? 'absolute right-0 bottom-1 size-10 object-contain drop-shadow-md'
                  : 'absolute right-0 bottom-0 h-14 w-16 object-contain drop-shadow-md'
              }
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
      <h3 className="flex-1 text-xl font-semibold">{name}</h3>
      <div className="mt-5 flex items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          {offers.map((offer) => (
            <CurrencyAmount
              key={offer.currency}
              currency={offer.currency}
              amount={offer.price}
              className="font-semibold text-white"
              iconClassName="size-5"
            />
          ))}
        </div>
        <Button
          variant="secondary"
          className="relative z-20 size-10 px-0"
          disabled={busy}
          aria-label={t('buy') + ' · ' + name}
          title={t('buy') + ' · ' + name}
          onClick={() => setConfirmation({ row, kind, name, offers })}
        >
          <ShoppingCart className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </StoreItemCard>
  ))
  let offer = view && items.find((item) => item.row.id === view.item.id)
  if (view && offer?.kind === 'BUNDLE' && view.item.capsuleLocked) {
    const { row } = offer
    const key = caseOffers(row, 'KEY')
    const box = caseOffers(row, 'CASE')
    const hasKey = (view.item.matchingKeys ?? view.item.keys) > 0
    if (view.item.instanceId && !hasKey && key.length)
      offer = { row, kind: 'KEY', name: row.keyName, offers: key }
    else if (!view.item.instanceId && hasKey && box.length)
      offer = { row, kind: 'CASE', name: row.name, offers: box }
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
      <span className="sr-only">
        {offer.kind === 'BUNDLE' ? labels.buyBundle : t('buy') + ' · ' + offer.name}
      </span>
      <CurrencyAmount
        currency={offer.offers[0].currency}
        amount={offer.offers[0].price}
        iconClassName="size-4 brightness-0"
      />
    </Button>
  )
  if (!failed && !cards.length && !view) return null
  return (
    <section className="mb-6">
      {view && <CaseOpening cases={cases} checkout={checkout} buying={busy} />}
      {confirmation && (
        <PurchaseConfirmModal
          name={confirmation.name}
          maxQuantity={confirmation.row.capsule && confirmation.kind !== 'KEY' ? MAX_CASE_QUANTITY : 1}
          description={
            confirmation.kind === 'BUNDLE'
              ? labels.includesKey.replace('{{name}}', confirmation.row.keyName)
              : undefined
          }
          options={confirmation.offers.map((offer) => ({
            currency: offer.currency,
            amount: offer.price,
            balance: offer.currency === 'P_CASH' ? cash : balance
          }))}
          busy={busy}
          onClose={() => {
            if (!pending.current) setConfirmation(null)
          }}
          onConfirm={(currency, quantity) => {
            const chosen = confirmation.offers.find((offer) => offer.currency === currency)
            if (chosen) void buy(confirmation, chosen, quantity)
          }}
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
