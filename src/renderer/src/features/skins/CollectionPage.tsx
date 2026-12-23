import { ClassicModeBanner } from '../settings/ClassicMode'
import { fundsMessage } from './funds-message'
import { toast } from 'react-toastify'
import { useEffect, useState } from 'react'
import { ArrowLeft, LoaderCircle } from 'lucide-react'
import { Button } from '../../components/ui/Button'
import { PurchaseConfirmModal } from './PurchaseConfirmModal'
import { useAuthStore } from '../auth/auth.store'
import { usePaymentsStore } from './payments.store'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { CurrencyAmount } from '../../components/CurrencyIcon'
import { CurrencySelect } from '../../components/CurrencySelect'
import { SkinCardPreview, SkinPreview } from './ShopPage'
import { useCollectionsStore } from './collections.store'
import { useCollectionText } from './collection-i18n'
import type { Skin, SkinCurrency } from '../../../../shared/skins'
import { twMerge } from 'tailwind-merge'

function CollectionItem({
  skin,
  blocked,
  onBuy,
  className
}: {
  skin: Skin & { owned: boolean }
  blocked: boolean
  onBuy: (skin: Skin, currency: SkinCurrency) => void
  className?: string
}) {
  const t = useCollectionText()
  const [preview, setPreview] = useState(false)
  return (
    <article
      className={twMerge(
        'flex min-h-80 flex-col border border-white/10 bg-neutral-900 p-5',
        className
      )}
    >
      <SkinCardPreview skin={skin} owned={skin.owned} onOpen={() => setPreview(true)} />
      {preview && <SkinPreview skin={skin} onClose={() => setPreview(false)} />}
      <h2 className="mt-3 text-xl font-semibold">{skin.name}</h2>
      <p className="mt-2 flex-1 text-sm leading-6 text-neutral-300">{skin.description}</p>
      <div className="mt-5 flex min-h-24 flex-col justify-end gap-2">
        {skin.owned ? (
          <p className="text-sm text-emerald-300">{t('owned')}</p>
        ) : (
          <>
            {skin.pointsEnabled && (
              <Button variant="secondary" disabled={blocked} onClick={() => onBuy(skin, 'POINTS')}>
                <span>{t('buy')}</span>
                <CurrencyAmount currency="POINTS" amount={skin.pricePoints} />
              </Button>
            )}
            {skin.pricePCash !== null && (
              <Button variant="secondary" disabled={blocked} onClick={() => onBuy(skin, 'P_CASH')}>
                <span>{t('buy')}</span>
                <CurrencyAmount currency="P_CASH" amount={skin.pricePCash} />
              </Button>
            )}
          </>
        )}
      </div>
    </article>
  )
}

export function CollectionPage() {
  const state = useCollectionsStore()
  const t = useCollectionText()
  const [item, setItem] = useState<{ skin: Skin; currency: SkinCurrency } | null>(null)
  const notice = state.buying ? 'pending' : state.notice
  const message = notice ? t(notice) : null
  useEffect(() => {
    if (!notice || !message) return
    const hasTopUp = notice === 'error' || notice === 'insufficient'
    const id =
      notice === 'pending'
        ? toast.loading(message)
        : toast(hasTopUp ? fundsMessage(message, () => toast.dismiss(id)) : message, {
            type: notice === 'success' || notice === 'owned' ? 'success' : 'error',
            autoClose: hasTopUp ? false : 5000,
            closeOnClick: !hasTopUp
          })
    return () => {
      toast.dismiss(id)
    }
  }, [notice, message])
  const collection = state.detail?.collection
  const points = useAuthStore((s) => s.session?.player.points)
  const cash = usePaymentsStore((s) => s.snapshot?.pCash)
  const pcashOnly = usePartnerBrandingStore((s) => s.shop?.pcashOnly === true)
  const currency = item?.currency ?? state.quote?.currency
  const amount = item
    ? item.currency === 'POINTS'
      ? item.skin.pricePoints
      : item.skin.pricePCash
    : state.quote?.total
  const uncertain = state.request?.id === state.selectedId
  return (
    <section className="collection-page h-[calc(100dvh-4rem)] min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain bg-neutral-950/95 px-5 py-6 text-white sm:h-[calc(100dvh-5rem)] md:px-10">
      <div className="mx-auto max-w-7xl">
        <ClassicModeBanner />
        <Button
          variant="ghost"
          onClick={state.close}
          disabled={state.buying || Boolean(state.request)}
        >
          <ArrowLeft className="size-4" />
          {t('back')}
        </Button>
        {!collection ? (
          <div
            className="mt-6 grid min-h-96 place-content-center border border-white/10"
            role="status"
          >
            <p>{t(state.status === 'error' ? 'unavailable' : 'loading')}</p>
          </div>
        ) : (
          <>
            <div className="mt-5 aspect-video overflow-hidden bg-neutral-900">
              {collection.videoUrl ? (
                <video
                  key={collection.videoUrl}
                  controls
                  playsInline
                  preload="metadata"
                  poster={collection.imageUrl}
                  src={collection.videoUrl}
                  aria-label={collection.name}
                  className="h-full w-full object-contain"
                />
              ) : (
                <img
                  src={collection.imageUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              )}
            </div>
            <div className="my-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
              <div className="min-w-0">
                <h1 className="text-3xl font-semibold md:text-4xl">{collection.name}</h1>
                <p className="mt-5 whitespace-pre-wrap text-lg leading-relaxed text-neutral-200 lg:text-xl">
                  {collection.description}
                </p>
              </div>
              <section
                aria-label={t('buyPackage')}
                className="border border-white/15 bg-neutral-900 p-5"
              >
                <h2 className="text-lg font-semibold">{t('buyPackage')}</h2>
                <p className="mt-2 text-sm text-amber-200">
                  {t('discount', { percent: String(collection.discountPercent) })}
                </p>
                <div className="mt-4 flex items-center justify-between gap-3 text-sm">
                  {t('currency')}
                  <CurrencySelect
                    value={state.currency}
                    label={t('currency')}
                    labels={{ P_CASH: t('pCash'), POINTS: t('points') }}
                    currencies={pcashOnly ? ['P_CASH'] : undefined}
                    disabled={state.buying || Boolean(state.request)}
                    onChange={(currency) => void state.setCurrency(currency)}
                  />
                </div>
                <div
                  className="mt-4 flex h-9 items-center justify-between gap-3 tabular-nums"
                  aria-live="polite"
                >
                  <span>{t('total')}</span>
                  {state.quote ? (
                    <div className="flex items-center gap-3">
                      <del className="text-sm text-neutral-400">
                        {state.quote.subtotal.toLocaleString()}
                      </del>
                      <CurrencyAmount currency={state.quote.currency} amount={state.quote.total} />
                    </div>
                  ) : (
                    <span>
                      {state.quoteStatus === 'loading' ? (
                        <LoaderCircle className="size-4 animate-spin" />
                      ) : (
                        '—'
                      )}
                    </span>
                  )}
                </div>
                <p className="mt-3 min-h-14 text-xs leading-5 text-neutral-300">{t('quoteHint')}</p>
                <Button
                  className="mt-3 h-11 w-full"
                  disabled={
                    state.buying ||
                    state.quoteStatus === 'loading' ||
                    (!state.quote && (state.notice === 'owned' || state.notice === 'success'))
                  }
                  onClick={async () => {
                    if (uncertain) return state.confirm(true)
                    if (!state.quote) await state.refreshQuote()
                    const current = useCollectionsStore.getState()
                    if (
                      current.selectedId === state.selectedId &&
                      current.currency === state.currency &&
                      current.quote
                    )
                      current.confirm(true)
                  }}
                >
                  {state.buying ? (
                    <LoaderCircle className="size-4 animate-spin" aria-label={t('pending')} />
                  ) : (
                    t(uncertain ? 'retry' : 'buyPackage')
                  )}
                </Button>
              </section>
            </div>
            <h2 className="mb-4 text-xl font-semibold">{t('individual')}</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {state.detail!.items.map((skin) => (
                <CollectionItem
                  key={skin.id}
                  skin={skin}
                  blocked={state.buying || Boolean(state.request)}
                  onBuy={(skin, currency) => setItem({ skin, currency })}
                />
              ))}
            </div>
            {!state.detail!.items.length && <p className="py-12 text-neutral-300">{t('empty')}</p>}
          </>
        )}
        {(state.confirmation || item) && currency && amount != null && (
          <PurchaseConfirmModal
            name={item?.skin.name ?? collection?.name ?? ''}
            options={[{ currency, amount, balance: currency === 'POINTS' ? points : cash }]}
            retrying={uncertain}
            busy={state.buying}
            onClose={() => {
              state.confirm(false)
              setItem(null)
            }}
            onConfirm={() => {
              if (item) void state.buyItem(item.skin.id, item.currency).finally(() => setItem(null))
              else void state.buy()
            }}
          />
        )}
      </div>
    </section>
  )
}
