import { StickerViewport } from '../sticker-editor/StickerViewport'
import { usePointsHidden } from '../partner-branding/use-points-hidden'
import { getCachedSkinModel } from '../skins/skin-model-cache'
import { RotatableSticker } from '../inventory/RotatableSticker'
import { launcherAudio } from '../audio/audio.manager'
import { rewardRarity, rewardRarityColors } from './reward-rarity'
import { skinRarityOrder } from '../skins/skin-rarity'
import { useEffectiveLauncherTheme } from '../settings/use-effective-launcher-theme'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type JSX } from 'react'
import { X, Check, Gift, LoaderCircle, ShieldCheck } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { Button } from '../../components/ui/Button'
import { CurrencyIcon } from '../../components/CurrencyIcon'
import { bundledWeaponPreview } from '../skins/bundled-weapon-previews'
import { SkinModelThumbnail } from '../skins/SkinModelThumbnail'
import { ensureStickerArtwork, useInventoryStore } from '../inventory/inventory.store'
import { useTranslation } from '../i18n/i18n'
import { combineRewards, type RewardReceipt } from '../../../../shared/reward-inbox'
import translations from './reward-translations.json'
import previewLabels from '../skins/skin-preview-translations.json'
import './reward-reveal.css'

function CountUp({ amount }: { amount: number }): JSX.Element {
  const [display, setDisplay] = useState(amount)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame = 0
    const start = performance.now()
    const tick = (now: number): void => {
      const progress = Math.min(1, (now - start) / 600)
      setDisplay(Math.round(amount * (1 - (1 - progress) ** 3)))
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [amount])
  return (
    <span className="tabular-nums" aria-label={`+${amount.toLocaleString()}`}>
      <span aria-hidden="true">+{display.toLocaleString()}</span>
    </span>
  )
}

function WeaponRewardModel({ reward }: { reward: RewardReceipt }): JSX.Element {
  const { language } = useTranslation()
  const [model, setModel] = useState<ArrayBuffer>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    void getCachedSkinModel(reward.itemId, '', 'view').then(
      bytes => { if (active) setModel(bytes) },
      () => { if (active) setFailed(true) }
    )
    return () => { active = false }
  }, [reward.itemId])
  const fallback = bundledWeaponPreview(reward.weaponKey!)
  if (failed) return fallback
    ? <img src={fallback} alt={reward.name ?? ''} className="h-full w-full object-contain" />
    : <Gift className="size-24" aria-label={reward.name ?? undefined} />
  return model ? <><StickerViewport fitPreview label={reward.name ?? ''} weaponKey={reward.weaponKey!}
    previewModel={model} presentationRotation={reward.previewRotation ?? undefined}
    hiddenTextures={reward.previewHiddenTextures ?? undefined} />
    <span className="pointer-events-none absolute bottom-2 left-2 text-left text-xs text-neutral-300">
      {translations[language].weaponControls}
    </span></>
    : <LoaderCircle className="size-7 animate-spin" />
}

function PrizeArtwork({ reward, caseReward }: { reward: RewardReceipt; caseReward: boolean }): JSX.Element {
  const { language } = useTranslation()
  const image = useInventoryStore((state) =>
    reward.imagePath ? state.images[reward.imagePath] : undefined
  )
  useEffect(() => {
    if (reward.type === 'STICKER' && reward.imagePath)
      void ensureStickerArtwork(reward.imagePath).catch(() => undefined)
  }, [reward.type, reward.imagePath])
  if (reward.type === 'POINTS' || reward.type === 'P_CASH')
    return <CurrencyIcon currency={reward.type} className="reward-coin" />
  if (caseReward && reward.type === 'SKIN' && reward.weaponKey) return <WeaponRewardModel reward={reward} />
  if (reward.type === 'SKIN' && reward.weaponKey) {
    const stock = bundledWeaponPreview(reward.weaponKey)
    return (
      <SkinModelThumbnail
        cacheKey={`reward:${reward.itemId}`}
        weaponKey={reward.weaponKey}
        skinId={reward.itemId}
        showAppliedStickers={false}
        previewRotation={reward.previewRotation ?? undefined}
        previewHiddenTextures={reward.previewHiddenTextures ?? undefined}
        fallback={
          stock ? (
            <img src={stock} alt="" className="h-full w-full object-contain" />
          ) : (
            <Gift className="mx-auto size-20 text-amber-100" />
          )
        }
        className="h-36 w-full"
      />
    )
  }
  if (caseReward && reward.type === 'STICKER' && reward.imagePath)
    return <><RotatableSticker imagePath={reward.imagePath} name={reward.name ?? ''} artwork={image} />
      <span className="pointer-events-none absolute bottom-2 left-2 text-left text-xs text-neutral-300">
        {previewLabels[language].rotate}
      </span></>
  if (image) return <img className="size-28 object-contain" alt="" src={image} />
  return reward.type === 'SHOWCASE' ? (
    <ShieldCheck className="size-24 text-violet-200" strokeWidth={1} />
  ) : (
    <Gift className="size-24 text-amber-100" strokeWidth={1} />
  )
}

function PrizeCard({
  reward,
  caseReward,
  revealed,
  className
}: {
  reward: RewardReceipt
  caseReward: boolean
  revealed: boolean
  className?: string
}): JSX.Element {
  const { language } = useTranslation()
  const text = translations[language]
  const currency = reward.type === 'POINTS' || reward.type === 'P_CASH'
  const card = useRef<HTMLElement>(null)
  useEffect(() => {
    const element = card.current
    const list = element?.parentElement
    if (!revealed || !element || !list) return
    const bounds = element.getBoundingClientRect()
    const viewport = list.getBoundingClientRect()
    if (bounds.bottom > viewport.bottom)
      list.scrollTo({
        top: list.scrollTop + bounds.bottom - viewport.bottom + 12,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth'
      })
  }, [revealed])
  return (
    <article
      ref={card}
      className={twMerge(
        'reward-prize',
        currency ? 'reward-prize-currency' : 'reward-prize-item',
        className
      )}
      style={{ '--reward-glow': rewardRarityColors[rewardRarity(reward)] } as CSSProperties}
      data-revealed={revealed}
      data-weapon-preview={caseReward && reward.type === 'SKIN' && !!reward.weaponKey}
      aria-hidden={!revealed}
      inert={!revealed}
    >
      <div className="reward-art" aria-hidden={caseReward ? undefined : true}>
        <div className="reward-halo" />
        <PrizeArtwork reward={reward} caseReward={caseReward} />
      </div>
      <div className="reward-prize-copy">
        {currency ? (
          <>
            <div className="reward-amount">
              {revealed ? (
                <CountUp amount={reward.amount} />
              ) : (
                <span>+{reward.amount.toLocaleString()}</span>
              )}
            </div>
            <p className="reward-kind">{text[reward.type]}</p>
          </>
        ) : (
          <>
            <p className="reward-item-name">{reward.name ?? text[reward.type]}</p>
            {!caseReward && <p className="reward-kind">
              {text[reward.type]}
              {reward.amount > 1 ? ` ×${reward.amount}` : ''}
            </p>}
          </>
        )}
      </div>
    </article>
  )
}

export function RewardReveal({
  receipts,
  caseReward = false,
  active = true,
  busy,
  onContinue,
  repeatAction,
  className
}: {
  receipts: RewardReceipt[]
  caseReward?: boolean
  active?: boolean
  busy: boolean
  onContinue: () => void
  repeatAction?: { label: string; run: () => void }
  className?: string
}): JSX.Element {
  const { language, t } = useTranslation()
  const text = translations[language]
  const theme = useEffectiveLauncherTheme()
  const pointsHidden = usePointsHidden()
  const prizes = useMemo(() => {
    const all = combineRewards(receipts).sort(
      (a, b) => skinRarityOrder.indexOf(rewardRarity(a)) - skinRarityOrder.indexOf(rewardRarity(b))
    )
    // A receipt that holds nothing but Points still has to be acknowledged.
    const visible = pointsHidden ? all.filter((reward) => reward.type !== 'POINTS') : all
    return visible.length ? visible : all
  }, [receipts, pointsHidden])
  const [exposed, setExposed] = useState(0)
  useEffect(() => {
    if (!active || exposed >= prizes.length) return
    const timer = window.setTimeout(
      () => {
        launcherAudio.playSfx(`reward${rewardRarity(prizes[exposed])}`)
        setExposed(exposed + 1)
      },
      exposed === 0 ? 250 : 850
    )
    return () => clearTimeout(timer)
  }, [active, exposed, prizes])
  const currentPrize = prizes[Math.max(0, exposed - 1)]
  const weaponReveal = caseReward && prizes.length === 1 && prizes[0].type === 'SKIN'
  const ready = exposed >= prizes.length
  return (
    <ModalDialog
      open={active}
      style={
        currentPrize
          ? ({ '--reward-glow': rewardRarityColors[rewardRarity(currentPrize)] } as CSSProperties)
          : undefined
      }
      vguiTitlebar={theme === 'vgui2'}
      label={text.title}
      labelledBy="reward-reveal-title"
      onClose={() => {
        if (!busy && ready) onContinue()
      }}
      className={twMerge('reward-reveal', caseReward && 'reward-case-preview', theme === 'vgui2' && 'reward-reveal-vgui2', className)}
    >
      <div className="reward-atmosphere" aria-hidden="true" />
      <div className="reward-sparks" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => (
          <i
            key={i}
            style={
              { '--spark-x': `${(i * 37) % 100}%`, '--spark-delay': `${i * 55}ms` } as CSSProperties
            }
          />
        ))}
      </div>
      {theme !== 'vgui2' && (
        <Button
          variant="ghost"
          className="absolute right-2 top-2 z-10 size-9 p-0"
          aria-label={t('icafe.close')}
          title={t('icafe.close')}
          disabled={busy || !ready}
          onClick={onContinue}
        >
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" aria-label={text.saving} />
          ) : (
            <X className="size-4" aria-hidden />
          )}
        </Button>
      )}
      <header className="reward-heading">
        <h2 id="reward-reveal-title">{text.title}</h2>
        <div className="reward-title-rule" />
      </header>
      <div className="reward-prizes" data-single={prizes.length === 1}>
        {prizes.map((reward, index) => (
          <PrizeCard
            key={`${reward.type}:${reward.itemId}:${reward.imagePath}`}
            reward={reward}
            caseReward={caseReward}
            revealed={index < exposed}
          />
        ))}
      </div>
      {(!weaponReveal || repeatAction) && <footer className="reward-footer" data-weapon-reveal={weaponReveal || undefined}>
        {!weaponReveal && <p>
          <Check className="size-3.5" />
          {text.saved}
        </p>}
        {repeatAction && (
          <Button className="reward-continue" onClick={repeatAction.run} disabled={busy || !ready}>
            {repeatAction.label}
          </Button>
        )}
      </footer>}
    </ModalDialog>
  )
}
