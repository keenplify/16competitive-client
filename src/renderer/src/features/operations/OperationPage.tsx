import { OperationStickerPreview } from './OperationStickerPreview'
import { inventoryText } from '../inventory/inventory-i18n'
import { Award, ChevronRight, Gift, LoaderCircle, LockKeyhole, Sparkles, Star } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { twMerge } from 'tailwind-merge'
import type { OperationTier } from '../../../../shared/operations'
import { Button } from '../../components/ui/Button'
import { CurrencyAmount, CurrencyIcon } from '../../components/CurrencyIcon'
import { SkinModelThumbnail } from '../skins/SkinModelThumbnail'
import { OperationSkinPreview } from './OperationSkinPreview'
import waterBackground from '../../assets/operations/pixel-water-background.png'
import { ModelViewer } from '../../libs/web-hlmv/ui/ModelViewer'
import { presentationModelPath } from '../party/party-models'
import { useLobbyLoadoutStore } from '../party/lobby-loadout.store'
import { useGameSettingsStore } from '../settings/game-settings.store'
import { useOperationStore } from './operation.store'
import { useCommunityCurrency, formatPCashText } from '../partner-branding/use-community-currency'
import { useTranslation } from '../i18n/i18n'

const safeImageUrl = (value: string | null): string | null => {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

const TIER_CARD_WIDTH = 160
const TIER_GAP = 12

const rewardName = (
  tier: OperationTier,
  communityCurrency: ReturnType<typeof useCommunityCurrency>,
  language?: string
): string => {
  if (tier.rewardType === 'STICKER')
    return `${tier.amount ?? 1} × ${tier.sticker?.name ?? inventoryText('stickers')}`
  if (tier.rewardType === 'SKIN') return tier.skin?.name ?? 'Weapon skin'
  if (tier.rewardType === 'POINTS') return `${(tier.amount ?? 0).toLocaleString()} Points`
  if (tier.rewardType === 'P_CASH')
    return `${formatPCashText(tier.amount ?? 0, communityCurrency, language)} Papa Cash`
  return tier.showcaseName ?? 'Showcase'
}

function RewardPreview({ tier }: { tier: OperationTier }): JSX.Element {
  if (tier.rewardType === 'STICKER')
    return <OperationStickerPreview tier={tier} className="absolute inset-0" />
  if (tier.rewardType === 'SKIN' && tier.skinId && tier.skin?.weaponKey) {
    return (
      <SkinModelThumbnail
        cacheKey={`operation-tier:${tier.id}`}
        skinId={tier.skinId}
        modelKey={tier.skinId}
        weaponKey={tier.skin.weaponKey}
        previewHiddenTextures={tier.skin.previewHiddenTextures}
        previewRotation={tier.skin.previewRotation}
        fallback={<Gift className="size-8 text-neutral-500" aria-hidden="true" />}
        className="absolute inset-2"
      />
    )
  }

  if (tier.rewardType === 'POINTS' || tier.rewardType === 'P_CASH') {
    return (
      <div className="absolute inset-0 grid place-items-center">
        <CurrencyIcon
          currency={tier.rewardType}
          animated
          className={tier.isMajor ? 'size-24' : 'size-20'}
        />
      </div>
    )
  }

  const Icon = tier.rewardType === 'SHOWCASE' ? Award : Gift

  return (
    <div className="absolute inset-0 grid place-items-center">
      <span className="relative grid size-16 place-items-center rounded-full border border-white/15 bg-white/5 shadow-[0_0_35px_rgba(56,189,248,0.08)]">
        <Icon className="size-8 text-sky-200" aria-hidden="true" />
        {tier.rewardType === 'SHOWCASE' && (
          <Sparkles className="absolute -top-2 -right-2 size-5 text-amber-300" aria-hidden="true" />
        )}
      </span>
    </div>
  )
}

function TierCard({
  tier,
  displayedPoints,
  lastViewedPoints,
  currentPoints,
  focused,
  onFocus
}: {
  tier: OperationTier
  displayedPoints: number
  lastViewedPoints: number
  currentPoints: number
  focused: boolean
  onFocus: (tier: OperationTier) => void
}): JSX.Element {
  const communityCurrency = useCommunityCurrency()
  const { language } = useTranslation()
  const unlocked = displayedPoints >= tier.requiredPoints
  const newlyUnlocked =
    tier.requiredPoints > lastViewedPoints && tier.requiredPoints <= currentPoints && unlocked
  return (
    <div data-tier-id={tier.id} className="w-40 shrink-0">
      <article
        className={twMerge(
          'relative flex h-44 w-full flex-col overflow-hidden border bg-neutral-950/90 shadow-xl transition-[transform,opacity,border-color,box-shadow] duration-500',
          tier.isMajor && 'border-amber-200/50',
          unlocked
            ? 'border-sky-300/60 opacity-100 shadow-[0_0_24px_rgba(56,189,248,0.16)]'
            : 'border-white/10 opacity-55 grayscale-[.45]',
          newlyUnlocked &&
            'operation-tier-pop border-amber-200/80 shadow-[0_0_38px_rgba(251,191,36,0.35)]',
          focused && 'scale-[1.04] border-sky-200 shadow-[0_0_32px_rgba(56,189,248,0.3)]'
        )}
      >
        <button
          type="button"
          className="operation-tier-focus absolute inset-0 z-10 cursor-pointer focus-visible:outline-2 focus-visible:outline-sky-300"
          aria-label={`Focus ${rewardName(tier, communityCurrency, language)}`}
          aria-pressed={focused}
          onClick={() => onFocus(tier)}
        />
        <div className="relative min-h-0 flex-1 overflow-hidden bg-[radial-gradient(circle_at_center,_rgba(14,116,144,0.22),_transparent_68%)]">
          <RewardPreview tier={tier} />
          {!unlocked && (
            <span className="absolute top-2 right-2   bg-black/65 p-1.5 text-neutral-300">
              <LockKeyhole className="size-3.5" aria-hidden="true" />
            </span>
          )}
          {tier.isMajor && (
            <span className="absolute top-2 left-2 inline-flex items-center gap-1   bg-amber-300/15 px-2 py-1 text-[9px] font-black tracking-[0.16em] text-amber-200 uppercase">
              <Star className="size-3 fill-current" aria-hidden="true" /> Major
            </span>
          )}
        </div>
        <div className="border-t border-white/10 px-3 py-2">
          <p className="truncate text-[10px] font-bold tracking-[0.12em] text-sky-300 uppercase">
            Tier {tier.tier}
          </p>
          <p
            className={twMerge(
              'mt-1 truncate font-semibold text-white',
              tier.isMajor ? 'text-sm' : 'text-xs'
            )}
          >
            {rewardName(tier, communityCurrency, language)}
          </p>
        </div>
      </article>
      <p className="mt-2 text-center text-[10px] font-semibold tabular-nums text-neutral-400">
        {tier.requiredPoints.toLocaleString()} OP required
      </p>
    </div>
  )
}

export function OperationPage(): JSX.Element {
  const communityCurrency = useCommunityCurrency()
  const { language } = useTranslation()
  const snapshot = useOperationStore((state) => state.snapshot)
  const status = useOperationStore((state) => state.mineStatus)
  const error = useOperationStore((state) => state.error)
  const loadMine = useOperationStore((state) => state.loadMine)
  const acknowledge = useOperationStore((state) => state.acknowledge)
  const operativeModel = useLobbyLoadoutStore((state) => state.playerModel)
  const installationPath = useGameSettingsStore((state) => state.savedPath)
  const [displayedPoints, setDisplayedPoints] = useState(0)
  const [focusedTierId, setFocusedTierId] = useState<string | null>(null)
  const carouselRef = useRef<HTMLDivElement>(null)
  const scrollFrameRef = useRef<number | null>(null)
  const wheelAnimationFrameRef = useRef<number | null>(null)
  const wheelTargetRef = useRef<number | null>(null)
  const acknowledgedRef = useRef<string | null>(null)

  useEffect(() => {
    void loadMine()
  }, [loadMine])

  const operation = snapshot?.operation ?? null
  const progress = snapshot?.progress ?? null
  const maxPoints =
    operation && operation.tiers.length > 0
      ? operation.tiers[operation.tiers.length - 1]!.requiredPoints
      : 1
  const lastViewedPoints = progress?.lastViewedPoints ?? 0
  const currentPoints = progress?.points ?? 0
  const focusedTier =
    operation?.tiers.find((tier) => tier.id === focusedTierId) ?? operation?.tiers[0] ?? null

  useEffect(
    () => () => {
      if (scrollFrameRef.current !== null) window.cancelAnimationFrame(scrollFrameRef.current)
      if (wheelAnimationFrameRef.current !== null) {
        window.cancelAnimationFrame(wheelAnimationFrameRef.current)
      }
    },
    []
  )

  const focusTier = (tier: OperationTier): void => {
    setFocusedTierId(tier.id)
    const carousel = carouselRef.current
    const card = carousel?.querySelector<HTMLElement>(`[data-tier-id="${tier.id}"]`) ?? undefined
    if (carousel && card) {
      if (wheelAnimationFrameRef.current !== null) {
        window.cancelAnimationFrame(wheelAnimationFrameRef.current)
        wheelAnimationFrameRef.current = null
      }
      const cardLeft = card.getBoundingClientRect().left - carousel.getBoundingClientRect().left
      const targetLeft =
        carousel.scrollLeft + cardLeft - (carousel.clientWidth - card.offsetWidth) / 2
      wheelTargetRef.current = targetLeft
      carousel.scrollTo({
        left: targetLeft,
        behavior: 'smooth'
      })
    }
  }

  const trackFocusedTier = (): void => {
    if (scrollFrameRef.current !== null) return
    scrollFrameRef.current = window.requestAnimationFrame(() => {
      scrollFrameRef.current = null
      const carousel = carouselRef.current
      if (!carousel || !operation) return
      const center = carousel.getBoundingClientRect().left + carousel.clientWidth / 2
      const cards = Array.from(carousel.querySelectorAll<HTMLElement>('[data-tier-id]'))
      const nearest = cards.reduce<HTMLElement | null>((best, card) => {
        const rect = card.getBoundingClientRect()
        const distance = Math.abs(rect.left + rect.width / 2 - center)
        if (!best) return card
        const bestRect = best.getBoundingClientRect()
        return distance < Math.abs(bestRect.left + bestRect.width / 2 - center) ? card : best
      }, null)
      const tierId = nearest?.dataset.tierId
      if (tierId) setFocusedTierId((current) => (current === tierId ? current : tierId))
    })
  }

  useEffect(() => {
    if (status !== 'ready') return
    const carousel = carouselRef.current
    if (!carousel) return
    wheelTargetRef.current = null

    const animateWheelScroll = (): void => {
      const target = wheelTargetRef.current
      if (target === null) {
        wheelAnimationFrameRef.current = null
        return
      }

      const distance = target - carousel.scrollLeft
      if (Math.abs(distance) < 0.5) {
        carousel.scrollLeft = target
        wheelTargetRef.current = null
        wheelAnimationFrameRef.current = null
        return
      }

      carousel.scrollLeft += distance * 0.2
      wheelAnimationFrameRef.current = window.requestAnimationFrame(animateWheelScroll)
    }

    const handleWheel = (event: WheelEvent): void => {
      const multiplier =
        event.deltaMode === 1 ? 36 : event.deltaMode === 2 ? carousel.clientWidth : 1
      const rawDelta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
      const delta = rawDelta * multiplier
      if (delta === 0) return

      const maxScrollLeft = Math.max(0, carousel.scrollWidth - carousel.clientWidth)
      const currentTarget = wheelTargetRef.current ?? carousel.scrollLeft
      const target = Math.max(0, Math.min(maxScrollLeft, currentTarget + delta))
      const canScroll = Math.abs(target - currentTarget) > 0.5
      if (!canScroll) return

      event.preventDefault()
      wheelTargetRef.current = target
      if (wheelAnimationFrameRef.current === null) {
        wheelAnimationFrameRef.current = window.requestAnimationFrame(animateWheelScroll)
      }
    }

    const resetWheelTarget = (): void => {
      wheelTargetRef.current = carousel.scrollLeft
    }

    carousel.addEventListener('wheel', handleWheel, { passive: false })
    carousel.addEventListener('pointerdown', resetWheelTarget)
    return () => {
      carousel.removeEventListener('wheel', handleWheel)
      carousel.removeEventListener('pointerdown', resetWheelTarget)
      if (wheelAnimationFrameRef.current !== null) {
        window.cancelAnimationFrame(wheelAnimationFrameRef.current)
        wheelAnimationFrameRef.current = null
      }
      wheelTargetRef.current = null
    }
  }, [operation?.id, status])

  useEffect(() => {
    if (!operation || !progress) return

    const start = Math.min(progress.lastViewedPoints, progress.points)
    const target = progress.points
    const shouldAcknowledge = target > start
    const acknowledgeKey = `${operation.id}:${target}`

    const acknowledgeOnce = (): void => {
      if (!shouldAcknowledge || acknowledgedRef.current === acknowledgeKey) return
      acknowledgedRef.current = acknowledgeKey
      void acknowledge(operation.id, target)
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const duration = Math.min(3_200, Math.max(1_050, 950 + (target - start) * 2.5))
    const startedAt = performance.now()
    let animationFrame = 0

    const frame = (now: number): void => {
      const elapsed = Math.min(1, (now - startedAt) / duration)
      const eased = 1 - Math.pow(1 - elapsed, 3)
      setDisplayedPoints(Math.round(start + (target - start) * eased))
      if (elapsed < 1) {
        animationFrame = window.requestAnimationFrame(frame)
        return
      }
      acknowledgeOnce()
    }

    // The counting animation runs entirely inside requestAnimationFrame so the
    // effect body never calls setState synchronously (which would cascade renders).
    animationFrame = window.requestAnimationFrame((now) => {
      if (!shouldAcknowledge || reducedMotion) {
        setDisplayedPoints(target)
        acknowledgeOnce()
        return
      }
      frame(now)
    })

    return () => window.cancelAnimationFrame(animationFrame)
  }, [acknowledge, operation, progress])

  const nextTier = useMemo(
    () => operation?.tiers.find((tier) => tier.requiredPoints > displayedPoints) ?? null,
    [displayedPoints, operation]
  )
  const progressPercent = Math.min(100, (displayedPoints / Math.max(1, maxPoints)) * 100)
  const tierCount = operation?.tiers.length ?? 0
  const rewardTrackWidth = tierCount * TIER_CARD_WIDTH + Math.max(0, tierCount - 1) * TIER_GAP
  const isWaterTheme = /water/i.test(operation?.title ?? '')
  const heroUrl =
    safeImageUrl(operation?.heroUrl ?? null) ?? (isWaterTheme ? waterBackground : null)
  const logoUrl = safeImageUrl(operation?.logoUrl ?? null)

  if (status === 'loading' || status === 'idle') {
    return (
      <div className="flex min-h-96 items-center justify-center" role="status">
        <LoaderCircle className="size-7 animate-spin text-sky-300" />
      </div>
    )
  }

  if (status === 'error') {
    return (
      <section className="py-12 text-center">
        <p className="text-sm text-rose-300">{error ?? 'Could not load Operation.'}</p>
        <Button className="mt-4" variant="ghost" onClick={() => void loadMine()}>
          Retry
        </Button>
      </section>
    )
  }

  if (!operation || !progress) {
    return (
      <section className="py-16 text-center">
        <p className="text-xs font-bold tracking-[0.2em] text-sky-400 uppercase">Operations</p>
        <h2 className="mt-3 text-2xl font-semibold">No active Operation</h2>
        <p className="mt-2 text-sm text-neutral-400">
          The next Operation will appear here when it becomes active.
        </p>
      </section>
    )
  }

  return (
    <section className="operation-enter mt-6 mobile:mt-2! overflow-hidden border border-white/10 bg-neutral-950 shadow-2xl">
      <header className="relative min-h-[520px] overflow-hidden bg-[radial-gradient(circle_at_70%_35%,rgba(14,116,144,.28),transparent_52%)] lg:min-h-[620px] mobile:min-h-[21rem]!">
        {heroUrl && (
          <img
            src={heroUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-center"
            draggable={false}
          />
        )}
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(3,7,18,.96),rgba(3,7,18,.76)_42%,rgba(3,7,18,.24)_78%),linear-gradient(0deg,rgba(3,7,18,.94),transparent_65%)]" />
        <div className="operation-hero-scan pointer-events-none absolute inset-0 opacity-30" />
        <div className="relative flex min-h-[520px] flex-col justify-between gap-8 p-6 sm:p-9 lg:min-h-[620px] lg:p-12 mobile:min-h-[21rem]! mobile:gap-3! mobile:p-4!">
          <div className="max-w-[55%] min-w-64">
            <div className="flex items-center gap-4">
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt=""
                  className="size-20 object-contain drop-shadow-2xl mobile:size-14!"
                  draggable={false}
                />
              )}
              <div>
                <p className="text-xs font-black tracking-[0.24em] text-sky-300 uppercase">
                  Operation
                </p>
                <h2 className="mt-1 text-4xl font-black tracking-tight text-white uppercase sm:text-5xl mobile:text-3xl!">
                  {operation.title}
                </h2>
              </div>
            </div>
            {operation.description && (
              <p className="mt-5 max-w-xl text-sm leading-6 text-neutral-200/85 mobile:mt-2! mobile:text-xs! mobile:leading-5!">
                {operation.description}
              </p>
            )}
            <div className="mt-6 flex flex-wrap gap-2 text-[10px] font-bold tracking-[0.14em] uppercase mobile:mt-3!">
              <span className="border border-sky-300/30 bg-sky-300/10 px-2.5 py-1.5 text-sky-200">
                {operation.phase}
              </span>
              <span className="border border-white/15 bg-black/30 px-2.5 py-1.5 text-neutral-200">
                {operation.accessType === 'FREE' ? (
                  'Free Operation'
                ) : (
                  <CurrencyAmount currency="P_CASH" amount={operation.pricePCash ?? 0} />
                )}
              </span>
              <span className="border border-white/15 bg-black/30 px-2.5 py-1.5 text-neutral-200">
                Ends {new Date(operation.endsAt).toLocaleDateString()}
              </span>
            </div>
          </div>

          <div className="relative h-80 drop-shadow-[-18px_20px_32px_rgba(0,0,0,.65)] md:absolute md:right-[-8%] md:bottom-[-10%] md:z-10 md:h-[126%] md:w-[58%] xl:right-[2%]">
            {focusedTier ? (
              <OperationSkinPreview key={focusedTier.id} tier={focusedTier} />
            ) : (
              <ModelViewer
                modelPath={presentationModelPath(operativeModel)}
                sourceRevision={installationPath ?? 'unloaded'}
                maxFrameRate={30}
                cameraLocked
                className="h-full w-full"
              />
            )}
          </div>

          <div className="w-fit min-w-56 border border-white/15 bg-black/55 px-5 py-4 backdrop-blur-sm mobile:px-3! mobile:py-2!">
            <p className="text-[10px] font-bold tracking-[0.18em] text-neutral-400 uppercase">
              Operation Points
            </p>
            <p className="mt-1 text-4xl font-black tabular-nums text-white mobile:text-2xl!">
              {displayedPoints.toLocaleString()}
              <span className="ml-2 text-sm text-sky-300">OP</span>
            </p>
            <p className="mt-2 text-xs text-neutral-400">
              {nextTier
                ? `${Math.max(0, nextTier.requiredPoints - displayedPoints).toLocaleString()} OP to Tier ${nextTier.tier}`
                : 'Operation track complete'}
            </p>
          </div>
        </div>
      </header>

      <div className="relative border-t border-white/10 bg-neutral-950/95 p-5 sm:p-7 mobile:p-3!">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3 mobile:mb-2!">
          <div>
            <p className="text-xs font-black tracking-[0.2em] text-sky-400 uppercase">
              Reward track
            </p>
            <h3 className="mt-1 text-xl font-semibold">Operation rewards</h3>
          </div>
          {currentPoints > lastViewedPoints && (
            <span className="inline-flex items-center gap-2 text-xs font-semibold text-amber-200">
              <Sparkles className="size-4" /> +{(currentPoints - lastViewedPoints).toLocaleString()}{' '}
              OP since last view
            </span>
          )}
        </div>
        <div className="mb-2 flex justify-between text-xs font-semibold tabular-nums text-neutral-300">
          <span>Progression</span>
          <span>
            {displayedPoints.toLocaleString()} / {maxPoints.toLocaleString()} OP
          </span>
        </div>
        <div className="relative">
          <div
            ref={carouselRef}
            onScroll={trackFocusedTier}
            className="overflow-x-auto overscroll-x-contain pt-2 pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            style={{ paddingInline: 'calc(50% - 5rem)' }}
            aria-label="Operation progression and reward tiers"
          >
            <div style={{ width: `${Math.max(TIER_CARD_WIDTH, rewardTrackWidth)}px` }}>
              <div className="relative mb-5 h-2">
                <div
                  className="absolute inset-0 bg-white/10"
                  role="progressbar"
                  aria-label="Operation reward progress"
                  aria-valuenow={Math.min(displayedPoints, maxPoints)}
                  aria-valuemin={0}
                  aria-valuemax={maxPoints}
                >
                  <div
                    className="operation-progress-sheen h-full bg-linear-to-r from-cyan-400 via-sky-300 to-blue-500 transition-[width] duration-75 ease-linear"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                {operation.tiers.map((tier, index) => {
                  const dotLeft =
                    ((index * (TIER_CARD_WIDTH + TIER_GAP) + TIER_CARD_WIDTH / 2) /
                      Math.max(TIER_CARD_WIDTH, rewardTrackWidth)) *
                    100
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      className="absolute top-1/2 z-10 grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
                      style={{ left: `${dotLeft}%` }}
                      aria-label={`Focus Tier ${tier.tier}: ${rewardName(tier, communityCurrency, language)}`}
                      aria-pressed={focusedTier?.id === tier.id}
                      onClick={() => focusTier(tier)}
                    >
                      <span
                        className={twMerge(
                          'size-2.5 rounded-full border border-white/60 bg-neutral-700 transition-[transform,background-color,border-color,box-shadow] hover:scale-125',
                          displayedPoints >= tier.requiredPoints && 'bg-sky-200',
                          tier.isMajor && 'size-3.5 border-amber-200',
                          focusedTier?.id === tier.id &&
                            'scale-125 border-sky-100 shadow-[0_0_10px_rgba(125,211,252,.75)]'
                        )}
                        aria-hidden="true"
                      />
                    </button>
                  )
                })}
              </div>
              <div className="flex gap-3">
                {operation.tiers.map((tier) => (
                  <TierCard
                    key={tier.id}
                    tier={tier}
                    displayedPoints={displayedPoints}
                    lastViewedPoints={lastViewedPoints}
                    currentPoints={currentPoints}
                    focused={focusedTier?.id === tier.id}
                    onFocus={focusTier}
                  />
                ))}
              </div>
            </div>
          </div>
          <div
            className="pointer-events-none absolute inset-y-0 right-0 flex w-10 items-center justify-end bg-linear-to-r from-transparent to-neutral-950 text-sky-300"
            aria-hidden="true"
          >
            <ChevronRight className="size-6" />
          </div>
        </div>
      </div>
    </section>
  )
}
