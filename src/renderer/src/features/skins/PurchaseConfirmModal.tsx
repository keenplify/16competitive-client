import { TopUpNow } from '../skins/TopUpNow'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { ShoppingCart, X } from 'lucide-react'
import { useState, type JSX, type ReactNode } from 'react'
import { useInventoryText } from '../inventory/inventory-i18n'
import { useTranslation } from '../i18n/i18n'
import copy from './purchase-text.json'
import { useEffectiveLauncherTheme } from '../settings/use-effective-launcher-theme'
import type { SkinCurrency } from '../../../../shared/skins'
import { CurrencyAmount } from '../../components/CurrencyIcon'
import { Button } from '../../components/ui/Button'

export function PurchaseConfirmModal({
  name,
  options,
  description,
  maxQuantity = 1,
  busy = false,
  retrying = false,
  onClose,
  onConfirm,
  error
}: {
  name: string
  options: { currency: SkinCurrency; amount: number; balance?: number }[]
  maxQuantity?: number
  description?: ReactNode
  error?: string
  retrying?: boolean
  busy?: boolean
  onClose: () => void
  onConfirm: (currency: SkinCurrency, quantity: number) => void
}): JSX.Element {
  const { language } = useTranslation()
  const labels = copy[language]
  const inventory = useInventoryText()
  const vgui = useEffectiveLauncherTheme() === 'vgui2'
  const [currency, setCurrency] = useState<SkinCurrency>(options[0]?.currency ?? 'POINTS')
  const [requestedQuantity, setQuantity] = useState(1)
  const selected = options.find((option) => option.currency === currency) ?? options[0]
  const limit = selected?.balance !== undefined && selected.amount > 0
    ? Math.min(maxQuantity, Math.floor(selected.balance / selected.amount))
    : maxQuantity
  const quantity = Math.max(1, Math.min(requestedQuantity, limit))
  const canAfford = Boolean(
    selected && (retrying || selected.balance === undefined || selected.balance >= selected.amount * quantity)
  )

  return (
    <>
      <ModalDialog
        open
        vguiTitlebar={false}
        onClose={() => {
          if (!busy) onClose()
        }}
        className="w-[calc(100%-2rem)] max-w-md overflow-hidden  border border-white/15 bg-neutral-950 shadow-2xl"
        labelledBy="purchase-confirm-title"
      >
        <header className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div>
            <p className="text-[10px] font-black tracking-[0.18em] text-sky-300 uppercase">
              {inventory('buy')}
            </p>
            <h2 id="purchase-confirm-title" className="mt-1 text-xl font-semibold text-white">
              {labels.title.replace('{{name}}', name)}
            </h2>
          </div>
          <Button
            className="size-9 px-0"
            variant="ghost"
            aria-label={inventory('close')}
            disabled={busy}
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
        </header>

        <div className="p-5">
          <p className="text-sm leading-6 text-neutral-300">{description ?? labels.question}</p>

          {maxQuantity > 1 && (
            <label className="mt-4 flex items-center justify-between text-sm">
              {labels.quantity}
              <select value={quantity} disabled={busy || limit < 2}
                onChange={(event) => setQuantity(Number(event.target.value))}
                className="w-20 border border-white/25 bg-neutral-900 px-2 py-1 text-white">
                {Array.from({ length: Math.max(1, limit) }, (_, i) => (
                  <option key={i + 1} value={i + 1}>{i + 1}</option>
                ))}
              </select>
            </label>
          )}
          <div className="mt-5 space-y-2">
            {options.map((option) => {
              const affordable = option.balance === undefined || option.balance >= option.amount * quantity
              const active = option.currency === currency
              return (
                <button
                  data-purchase-currency={option.currency}
                  key={option.currency}
                  type="button"
                  className={[
                    'flex w-full items-center justify-between  border px-4 py-3 text-left transition',
                    active
                      ? 'border-sky-300/60 bg-sky-300/10'
                      : 'border-white/10 bg-white/[0.03] hover:border-white/20',
                    !affordable ? 'opacity-55' : ''
                  ].join(' ')}
                  disabled={busy}
                  onClick={() => setCurrency(option.currency)}
                >
                  <CurrencyAmount
                    currency={option.currency}
                    amount={option.amount * quantity}
                    className="text-base font-bold text-white"
                    iconClassName="size-7"
                  />
                  <span className="text-xs text-neutral-400">
                    {labels.balance} {option.balance?.toLocaleString(language) ?? '—'}
                  </span>
                </button>
              )
            })}
          </div>

          {error && (
            <p role="alert" className="mt-3 text-xs text-rose-300">
              {error}
            </p>
          )}
          {!canAfford && selected && (
            <p className="mt-3 text-xs text-rose-300">
              {inventory('funds')} <TopUpNow />
            </p>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t border-white/10 px-5 py-4">
          {!vgui && (
            <Button variant="ghost" disabled={busy} onClick={onClose}>
              {inventory('cancel')}
            </Button>
          )}
          <Button
            data-confirm-purchase
            variant="primary"
            disabled={busy || !selected || !canAfford}
            onClick={() => selected && onConfirm(selected.currency, quantity)}
          >
            <ShoppingCart className="mr-2 size-4" aria-hidden="true" />
            {busy ? inventory('pending') : labels.purchase}
          </Button>
        </footer>
      </ModalDialog>
    </>
  )
}
