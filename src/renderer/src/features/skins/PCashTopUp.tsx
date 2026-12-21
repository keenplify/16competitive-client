import { useEffect, type JSX } from 'react'
import { LoaderCircle, Plus, RotateCcwClock, X } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { Button } from '../../components/ui/Button'
import { TextField } from '../../components/ui/TextField'
import { useAuthStore } from '../auth/auth.store'
import { useTranslation } from '../i18n/i18n'
import { hostedCommunityBrand } from '../partner-branding/partner-identity'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { topUpMethods } from '../../../../shared/payment-preference'
import { usePaymentsStore } from './payments.store'
import {
  LOCAL_TOP_UP_PRESETS,
  PCASH_PER_USDT,
  localMinorFromAmount,
  pCashFromLocalMinor,
  usdFromPCash
} from '../../../../shared/payments'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { ManualTransferPopup } from './ManualTopUp'
import { CurrencyIcon } from '../../components/CurrencyIcon'
import { TopUpAmountTile } from './TopUpAmounts'
import { topUpPrice } from './top-up-price'
import { TopUpHistory } from './TopUpHistory'
import { UnfinishedTopUpBanner } from './UnfinishedTopUpBanner'

export function PCashTopUpButton({ className }: { className?: string }): JSX.Element {
  const { t } = useTranslation()
  const open = usePaymentsStore((state) => state.open)
  const toggle = usePaymentsStore((state) => state.toggle)
  return (
    <Button
      variant="ghost"
      className={twMerge(
        'h-8 shrink-0 gap-1.5 whitespace-nowrap px-3 py-1 text-amber-200 hover:bg-amber-300/10 hover:text-amber-100',
        className
      )}
      aria-expanded={open}
      aria-haspopup="dialog"
      aria-controls="p-cash-top-up"
      onClick={toggle}
    >
      <Plus className="size-4" aria-hidden="true" />
      {t('payments.topUp')}
    </Button>
  )
}

export function PCashTopUpModal({ className }: { className?: string }): JSX.Element | null {
  const { t, language } = useTranslation()
  const priority = usePartnerBrandingStore(
    (state) => state.branding?.priorityPaymentMethod ?? state.joinedBranding?.priorityPaymentMethod
  )
  const policy = usePartnerBrandingStore(state => state.branding ?? state.joinedBranding)
  const ownerId = useAuthStore((state) => state.session?.player.id ?? null)
  const {
    open,
    historyOpen,
    customOpen,
    amount,
    snapshot,
    busy,
    error,
    initialize,
    setAmount,
    choosePreset,
    localAmount,
    setLocalAmount,
    chooseLocalPreset,
    showCustom,
    load,
    create,
    close,
    methodId,
    preferredProvider,
    activeManualId,
    selectMethod,
    manualAction,
    showHistory
  } = usePaymentsStore()
  useEffect(() => {
    initialize(ownerId)
  }, [initialize, ownerId])
  useEffect(() => {
    if (!open || !ownerId) return
    void load()
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, 15_000)
    const onFocus = (): void => {
      void load()
    }
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [open, ownerId, load, priority])
  if (!open) return null
  const activeManual = snapshot?.manual?.orders.find((order) => order.id === activeManualId)
  const manualMethod = snapshot?.manual?.methods.find((method) => method.id === methodId)
  const paymongo = methodId === 'paymongo'
  const polar = methodId === 'polar'
  const manual = methodId !== 'paymento' && !paymongo && !polar
  const priceMethod = paymongo
    ? snapshot?.paymongo?.minorPerUsd
      ? { currency: 'PHP', minorPerUsd: snapshot.paymongo.minorPerUsd }
      : undefined
    : polar
      ? { currency: 'USD', minorPerUsd: 100 }
      : manualMethod
  // A community that shows its own currency sells round amounts of it; P-Cash is not shown.
  const local = manual && manualMethod?.localAmounts ? manualMethod : null
  const localPrice = (units: number): string =>
    new Intl.NumberFormat(language, {
      style: 'currency',
      currency: local?.currency ?? 'USD',
      maximumFractionDigits: 0
    }).format(units)
  const localMinor = local ? localMinorFromAmount(localAmount, local.minorPerUsd, local.minTopUpMinor) : null
  const localMinimum = local
    ? local.minTopUpMinor
      ? Math.ceil(local.minTopUpMinor / 100)
      : Math.ceil(local.minorPerUsd / 100)
    : 0
  // The server credits at its own rate when the request is made; this is today's figure.
  const localPCash = (minor: number): string =>
    `${pCashFromLocalMinor(minor, local?.minorPerUsd ?? 100).toLocaleString(language)} P-Cash`
  const usd = local ? (localMinor === null ? null : 1) : usdFromPCash(amount)
  const price = local
    ? localMinor === null
      ? '—'
      : localPrice(localMinor / 100)
    : usd !== null && (paymongo ? priceMethod : !manual || manualMethod)
      ? topUpPrice(usd, priceMethod, language)
      : '—'
  const methods = topUpMethods(preferredProvider, priority, snapshot, policy?.communityBrandOnly ? policy.partnerId : hostedCommunityBrand()?.id, policy?.partnerId)
  const selectedAvailable = methods.some(method => method.id === methodId && !method.disabled)
  const onClose = close
  return (
    <>
      <ModalDialog
        open
        vguiTitlebar={false}
        onClose={onClose}
        labelledBy="p-cash-top-up-title"
        describedBy="p-cash-top-up-rate"
        className={className}
      >
        <div id="p-cash-top-up">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <CurrencyIcon currency="P_CASH" className="size-9" />
              <div>
                <h2 id="p-cash-top-up-title" className="text-xl font-semibold">
                  {t('payments.title')}
                </h2>
                <p id="p-cash-top-up-rate" className="mt-1 text-sm text-amber-200">
                  {local
                    ? t('payments.localRate', { method: local.name })
                    : t(methodId === 'paymento' ? 'payments.rate' : 'payments.usdRate')}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 gap-1">
              <Button
                variant="ghost"
                className="gap-2 px-3 text-amber-200 hover:text-amber-100"
                aria-haspopup="dialog"
                onClick={showHistory}
              >
                <RotateCcwClock className="size-5" aria-hidden="true" />
                {t('payments.viewHistory')}
              </Button>
              <Button
                autoFocus
                variant="ghost"
                className="size-11 px-0"
                aria-label={t('payments.close')}
                title={t('payments.close')}
                onClick={onClose}
              >
                <X className="size-5" aria-hidden="true" />
              </Button>
            </div>
          </header>
          <div className="space-y-5 p-5 sm:p-6">
            <UnfinishedTopUpBanner />
            <label className="grid gap-2 text-sm font-medium">
              {t('payments.method')}
              <select
                className="h-11 w-full rounded-none border border-white/15 bg-neutral-950 px-3 text-white"
                value={methodId}
                disabled={busy}
                onChange={(e) => selectMethod(e.target.value)}
              >
                {methods.map((method) => (
                  <option key={method.id} value={method.id} disabled={method.disabled}>
                    {method.label}
                  </option>
                ))}
              </select>
            </label>
            <form
              onSubmit={(event) => {
                event.preventDefault()
                if (!selectedAvailable) return
                if (manual) void manualAction('create')
                else void create()
              }}
              className="space-y-5"
            >
              <fieldset disabled={busy}>
                <legend className="mb-3 text-base font-medium">
                  {t(local ? 'payments.localPresets' : 'payments.pCashPresets')}
                </legend>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {local &&
                    LOCAL_TOP_UP_PRESETS.map((units) => (
                      <TopUpAmountTile
                        key={units}
                        hideCurrency
                        amount={localPrice(units)}
                        price={localPCash(units * 100)}
                        selected={!customOpen && Number(localAmount) === units}
                        label={`${localPrice(units)}, ${localPCash(units * 100)}`}
                        disabled={localMinorFromAmount(String(units), local.minorPerUsd, local.minTopUpMinor) === null}
                        onSelect={() => chooseLocalPreset(String(units))}
                      />
                    ))}
                  {!local && [5, 10, 50, 100, 200, 300, 400, 500].map((value) => {
                    const pCash = value * PCASH_PER_USDT
                    const cost = (paymongo ? !priceMethod : manual && !manualMethod)
                      ? '—'
                      : topUpPrice(value, priceMethod, language)
                    return (
                      <TopUpAmountTile
                        key={value}
                        amount={pCash.toLocaleString(language)}
                        price={cost}
                        selected={!customOpen && Number(amount) === pCash}
                        label={t('payments.option', {
                          amount: pCash.toLocaleString(language),
                          price: cost
                        })}
                        onSelect={() => choosePreset(String(pCash))}
                      />
                    )
                  })}
                </div>
                <Button
                  variant="secondary"
                  className="mt-3 w-full"
                  aria-expanded={customOpen}
                  aria-controls="p-cash-custom"
                  onClick={showCustom}
                >
                  <Plus className="mr-2 size-4" aria-hidden="true" />
                  {t('payments.custom')}
                </Button>
              </fieldset>
              {customOpen && (
                <div id="p-cash-custom" className="space-y-2">
                  <TextField
                    autoFocus
                    id="p-cash-amount"
                    label={
                      local
                        ? t('payments.localAmount', { currency: local.currency })
                        : t('payments.pCashAmount')
                    }
                    type="number"
                    min={local ? localMinimum : 100}
                    max={local ? Math.floor(local.minorPerUsd * 100) : 1000000}
                    step={local ? 1 : 100}
                    inputMode="numeric"
                    value={local ? localAmount : amount}
                    disabled={busy}
                    required
                    className="text-lg"
                    aria-describedby="p-cash-amount-help"
                    onChange={(event) =>
                      (local ? setLocalAmount : setAmount)(event.target.value)
                    }
                  />
                  <p id="p-cash-amount-help" className="text-xs text-neutral-400">
                    {local
                      ? t('payments.localLimits', { minimum: localPrice(localMinimum) })
                      : t('payments.pCashLimits')}
                  </p>
                </div>
              )}
              <div
                className="flex min-h-16 items-center justify-between gap-4 border-t border-white/10 pt-5 tabular-nums"
                aria-live="polite"
              >
                {local ? (
                  <span className="inline-flex items-center gap-1.5 text-sm text-neutral-300">
                    <CurrencyIcon currency="P_CASH" className="size-4" />
                    {localMinor === null ? '—' : localPCash(localMinor)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2">
                    <CurrencyIcon currency="P_CASH" className="size-7" />
                    <span className="text-2xl font-semibold">
                      {usd !== null ? Number(amount).toLocaleString(language) : '—'}
                    </span>
                  </span>
                )}
                <span className="text-right text-xl font-semibold text-amber-200">{price}</span>
              </div>
              <Button
                type="submit"
                className="h-12 w-full text-base"
                disabled={
                  busy ||
                  !selectedAvailable || usd === null ||
                  (manual
                    ? !manualMethod
                    : paymongo
                      ? !snapshot?.paymongo?.enabled
                      : polar
                        ? !snapshot?.polar?.enabled
                        : !snapshot?.enabled)
                }
              >
                {busy ? (
                  <LoaderCircle
                    className="mr-2 size-5 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                ) : (
                  <Plus className="mr-2 size-5" aria-hidden="true" />
                )}
                {t(manual ? 'payments.transfer' : 'payments.create')}
              </Button>
              <p className="text-sm leading-5 text-neutral-400">
                {t(
                  manual
                    ? 'payments.manualHelp'
                    : paymongo
                      ? 'payments.paymongoHelp'
                      : polar
                        ? 'payments.polarHelp'
                        : 'payments.help'
                )}
              </p>
              <div className="h-16 overflow-y-auto text-sm" role="status" aria-live="polite">
                {error ? (
                  <p className="text-rose-300">
                    {t(manual ? 'payments.manualError' : 'payments.error')}
                  </p>
                ) : snapshot && (!methods.some(method => !method.disabled) ||
                  !(paymongo ? snapshot.paymongo?.enabled : polar ? snapshot.polar?.enabled : snapshot.enabled) &&
                  !manual) ? (
                  <p className="text-neutral-300">{t('payments.unavailable')}</p>
                ) : busy ? (
                  <p className="text-neutral-300">{t('payments.loading')}</p>
                ) : null}
              </div>
            </form>
          </div>
        </div>
      </ModalDialog>
      {historyOpen && <TopUpHistory />}
      {activeManual && <ManualTransferPopup order={activeManual} />}
    </>
  )
}
