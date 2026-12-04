import { PurchaseConfirmModal } from './PurchaseConfirmModal'
import { usePaymentsStore } from './payments.store'
import { type JSX } from 'react'
import { Check, Headphones, LoaderCircle, Play, Square } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import {
  musicKitEvents,
  musicKitPreviewEvent,
  type MusicEvent,
  type MusicKit
} from '../../../../shared/music-kits'
import { Button } from '../../components/ui/Button'
import { SelectField } from '../../components/ui/SelectField'
import { CurrencyAmount } from '../../components/CurrencyIcon'
import { useTranslation } from '../i18n/i18n'
import { useAuthStore } from '../auth/auth.store'
import { useMusicKitsStore } from './music-kits.store'
import { MusicKitArtwork } from './MusicKitLoadout'
import { MusicKitCredit } from './MusicKitCredit'
import { musicCueLabel } from './music-cue-label'

export function MusicKitStoreCard({
  kit,
  owned,
  equipped,
  pending,
  playing,
  event,
  onEvent,
  onPreview,
  onBuy,
  onEquip,
  className
}: {
  kit: MusicKit
  owned: boolean
  equipped: boolean
  pending: boolean
  playing: boolean
  event: MusicEvent
  onEvent: (event: MusicEvent) => void
  onPreview: () => void
  onBuy: () => void
  onEquip: () => void
  className?: string
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <article
      className={twMerge(
        'music-store-card flex min-h-72 min-w-0 flex-col border border-white/10 bg-neutral-900/90 p-5',
        className
      )}
    >
      <MusicKitArtwork
        kit={kit}
        className="weapon-preview-well mb-4 h-40 w-full border border-white/10 bg-neutral-950/70 p-3"
      />
      <p className="flex items-center gap-2 text-xs font-bold text-sky-400">
        <Headphones className="size-4" aria-hidden="true" />
        {t('music.item')}
      </p>
      <h2 className="mt-2 break-words text-xl font-semibold">{kit.name}</h2>
      <MusicKitCredit kit={kit} className="mt-1" />
      <div className="mt-3 flex-1">
        <SelectField
          label={t('music.event')}
          aria-label={t('music.event')}
          value={musicKitPreviewEvent(kit, event) ?? ''}
          disabled={musicKitEvents(kit).length === 0}
          onChange={(e) => onEvent(e.target.value as MusicEvent)}
          className="h-8 min-w-0 text-xs"
        >
          {musicKitEvents(kit).map((value) => (
            <option key={value} value={value}>
              {musicCueLabel(t, value)}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="mt-3 flex min-h-6 items-center justify-between gap-2 text-sm">
        {owned ? (
          <span className="text-emerald-300">{t(equipped ? 'music.equipped' : 'music.owned')}</span>
        ) : kit.pointsEnabled === false ? (
          kit.pricePCash != null ? (
            <CurrencyAmount currency="P_CASH" amount={kit.pricePCash} />
          ) : (
            t('music.currencyUnavailable')
          )
        ) : kit.pricePoints === 0 ? (
          t('music.free')
        ) : (
          <span className="flex flex-wrap items-center gap-3">
            <CurrencyAmount currency="POINTS" amount={kit.pricePoints} />
            {kit.pricePCash != null && <CurrencyAmount currency="P_CASH" amount={kit.pricePCash} />}
          </span>
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button
          variant="ghost"
          className="h-9 min-w-0 gap-2 px-2 text-xs"
          aria-label={`${t(playing ? 'music.stop' : 'music.preview')}: ${kit.name}`}
          disabled={musicKitEvents(kit).length === 0}
          onClick={onPreview}
        >
          {playing ? (
            <Square className="size-4 shrink-0" aria-hidden="true" />
          ) : (
            <Play className="size-4 shrink-0" aria-hidden="true" />
          )}
          {t(playing ? 'music.stop' : 'music.preview')}
        </Button>
        <Button
          variant={owned ? 'ghost' : 'secondary'}
          className="h-9 min-w-0 gap-2 px-2 text-xs"
          disabled={
            pending || equipped || (!owned && kit.pointsEnabled === false && kit.pricePCash == null)
          }
          onClick={owned ? onEquip : onBuy}
        >
          {pending ? (
            <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
          ) : equipped ? (
            <Check className="size-4 shrink-0" aria-hidden="true" />
          ) : null}
          {t(equipped ? 'music.equipped' : owned ? 'music.equip' : 'music.buy')}
        </Button>
      </div>
    </article>
  )
}

export function MusicKitPurchaseDialog(): JSX.Element | null {
  const { t } = useTranslation()
  const state = useMusicKitsStore()
  const points = useAuthStore((s) => s.session?.player.points ?? 0)
  const pCash = usePaymentsStore((s) => s.snapshot?.pCash)
  const kit=state.confirm
  if (!kit) return null
  return <PurchaseConfirmModal key={kit.id} name={kit.name}
    description={t('music.nextMatch')}
    options={[
      ...(kit.pointsEnabled!==false ? [{currency:'POINTS' as const,amount:kit.pricePoints,balance:points}] : []),
      ...(kit.pricePCash!=null ? [{currency:'P_CASH' as const,amount:kit.pricePCash,balance:pCash}] : [])
    ]}
    error={state.error ? t(state.error) : undefined}
    busy={state.pending} onClose={()=>state.choosePurchase(null)}
    onConfirm={currency=>{state.setCurrency(currency);void state.buy()}} />
}
