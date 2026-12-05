import { isKeylessCapsule } from '../../../../shared/cases'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type CSSProperties
} from 'react'
import { useStore } from 'zustand'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { useInventoryText } from '../inventory/inventory-i18n'
import { X, KeyRound, PackageOpen } from 'lucide-react'
import { toast } from 'react-toastify'
import { Button } from '../../components/ui/Button'
import { useTranslation } from '../i18n/i18n'
import { registerToastDialog } from '../../components/ui/modal-toast-host'
import { RewardReveal } from '../rewards/RewardReveal'
import { SkinModelThumbnail } from '../skins/SkinModelThumbnail'
import { bundledWeaponPreview } from '../skins/bundled-weapon-previews'
import { ensureStickerArtwork, useInventoryStore } from '../inventory/inventory.store'
import { skinRarity, skinRarityOrder } from '../skins/skin-rarity'
import type { CaseSkin, CasePrize, CaseSticker } from '../../../../shared/cases'
import type { CaseStore } from './case-store'
import strings from './text.json'
import { rewardRarity, rewardRarityColors } from '../rewards/reward-rarity'
import { StickerInspectDialog } from './StickerInspectDialog'
import { CaseScene } from './CaseScene'
import { launcherAudio } from '../audio/audio.manager'
import { openingDuration } from './dust-opening'
import { CaseIcon } from './CaseIcon'
import './cases.css'
const spinDuration = 8000
const winnerIndex = 47
function useText() {
  return strings[useTranslation().language]
}
export function CaseTiles({
  cases,
  showCases,
  showKeys
}: {
  cases: CaseStore
  showCases: boolean
  showKeys: boolean
}) {
  const { items, loading, failed } = useStore(cases.store)
  const t = useText()
  if (failed)
    return (
      <div className="col-span-full flex items-center gap-3" role="alert">
        {t.loadFailed}
        <Button
          onClick={() => {
            const id = toast.loading(t.retry)
            void cases.load().then(() => {
              const fail = cases.store.getState().failed
              toast.update(id, {
                render: fail ? t.loadFailed : t.loaded,
                type: fail ? 'error' : 'success',
                isLoading: false,
                autoClose: 2500
              })
            })
          }}
        >
          {t.retry}
        </Button>
      </div>
    )
  if (loading && !items.length)
    return <div className="col-span-full h-20 animate-pulse bg-white/5" aria-busy="true" />
  return items.map((item) => (
    <div key={item.id} className="contents">
      {showCases && item.cases > 0 && (
        <button
          type="button"
          className="case-tile"
          onClick={() => cases.inspect(item)}
          aria-label={t.view + ' · ' + item.name}
        >
          <CaseIcon kind="CASE" item={item} />
          <strong>{item.name}</strong>
          <span>
            {t.view} · ×{item.cases}
          </span>
        </button>
      )}
      {showKeys && item.keys > 0 && (
        <button
          type="button"
          className="case-tile"
          aria-label={item.keyName + ' · ' + t.view + ' · ' + item.name}
          onClick={() => cases.inspect(item)}
        >
          <CaseIcon kind="KEY" item={item} className="case-key-art" />
          <strong>{item.keyName}</strong>
          <span>
            {t.key} · ×{item.keys}
          </span>
        </button>
      )}
    </div>
  ))
}
function SkinCard({ skin, quantity }: { skin: CaseSkin; quantity?: number }) {
  const stock = bundledWeaponPreview(skin.weaponKey)
  const fallback = stock ? (
    <img src={stock} alt="" className="h-full w-full object-contain" />
  ) : (
    <PackageOpen aria-hidden />
  )
  return (
    <div
      className="case-skin"
      data-owned={skin.owned || undefined}
      data-tier={skinRarity({ ...skin, pricePCash: null, pointsEnabled: true })}
    >
      {quantity && <span className="case-owned-count">×{quantity}</span>}
      <div className="case-skin-art">
        <SkinModelThumbnail
          cacheKey={'case:' + skin.id}
          weaponKey={skin.weaponKey}
          skinId={skin.id}
          showAppliedStickers={false}
          className="h-full w-full"
          fallback={fallback}
        />
      </div>
      <strong title={skin.name}>{skin.name}</strong>
    </div>
  )
}
function PrizeCard({
  prize,
  onInspect,
  selected
}: {
  prize: CasePrize
  onInspect?: (sticker: CaseSticker) => void
  selected?: boolean
}) {
  const path = 'imagePath' in prize ? prize.imagePath : undefined
  const image = useInventoryStore((state) => (path ? state.images[path] : undefined))
  useEffect(() => {
    if (path) void ensureStickerArtwork(path).catch(() => undefined)
  }, [path])
  if (!('stickerTier' in prize)) return <SkinCard skin={prize} quantity={onInspect && prize.owned ? 1 : undefined} />
  const Tile = onInspect ? 'button' : 'div'
  return (
    <Tile
      type={onInspect ? 'button' : undefined}
      onClick={onInspect ? () => onInspect(prize) : undefined}
      aria-pressed={onInspect ? selected : undefined}
      className="case-skin"
      data-owned={prize.owned || undefined}
      data-tier={skinRarityOrder[prize.stickerTier]}
      style={{ borderColor: rewardRarityColors[skinRarityOrder[prize.stickerTier]] }}
    >
      {onInspect && (prize.ownedCount ?? 0) > 0 && <span className="case-owned-count">×{prize.ownedCount}</span>}
      <div className="case-skin-art case-sticker-art">
        {image ? <img src={image} alt="" /> : <PackageOpen aria-hidden />}
      </div>
      <strong title={prize.name}>{prize.name}</strong>
    </Tile>
  )
}
export function CaseOpening({
  cases,
  checkout,
  buying = false
}: {
  cases: CaseStore
  checkout?: ReactNode
  buying?: boolean
}) {
  const inventoryText = useInventoryText()
  const v = useStore(cases.store, (s) => s.view)!
  const t = useText()
  const nextCase = useStore(cases.store, cases.nextCase)
  const stage = v.stage
  const item = v.item
  const contents = useMemo(
    () => [...item.pool.filter((prize) => !prize.owned), ...item.pool.filter((prize) => prize.owned)],
    [item.pool]
  )
  const hasOpeningItems = Boolean(item.instanceId && (isKeylessCapsule(item) || (item.matchingKeys ?? item.keys) > 0))
  const [selection, setSelection] = useState<{ caseId: string; sticker: CaseSticker } | null>(null)
  const sticker =
    stage === 'inspect' && selection?.caseId === item.id ? selection.sticker : undefined

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const preview = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const cinema = useRef<HTMLDialogElement>(null)
  const presenting = stage !== 'inspect' && (!item.capsule || stage !== 'request')
  useLayoutEffect(() => {
    const dialog = cinema.current
    const origin = preview.current
    if (!presenting || !dialog || !origin) return
    const rect = origin.getBoundingClientRect()
    dialog.showModal()
    const releaseToasts = registerToastDialog(dialog)
    const target = dialog.getBoundingClientRect()
    const zoom =
      reduced || item.capsule
        ? null
        : dialog.animate(
            [
              {
                top: rect.top + 'px',
                left: rect.left + 'px',
                width: rect.width + 'px',
                height: rect.height + 'px'
              },
              { top: '0px', left: '0px', width: target.width + 'px', height: target.height + 'px' }
            ],
            { duration: 550, easing: 'cubic-bezier(.22,.72,.2,1)' }
          )
    return () => {
      zoom?.cancel()
      releaseToasts()
      dialog.close()
    }
  }, [presenting, reduced, item.capsule])
  useEffect(() => {
    if (stage !== 'unlock' && stage !== 'roulette') return
    const next = stage === 'unlock' ? 'roulette' : 'reward'
    const timer = setTimeout(
      () => cases.advance(stage, next),
      reduced ? 100 : stage === 'unlock' ? openingDuration : spinDuration + 500
    )
    return () => clearTimeout(timer)
  }, [stage, cases, reduced])
  useEffect(() => {
    if (stage !== 'unlock') return
    // Blender's Open marker is frame 85 of the original 24 fps animation.
    const impact = setTimeout(
      () => {
        if (!document.hidden) launcherAudio.playSfx('caseLidImpact')
      },
      reduced ? 0 : (84 * 1000) / 24
    )
    return () => clearTimeout(impact)
  }, [stage, reduced])
  useEffect(() => {
    const reel = track.current
    const marker = reel?.nextElementSibling
    const first = reel?.children[0]
    const second = reel?.children[1]
    if (stage !== 'roulette' || reduced || !first || !second || !marker) return
    let previous = 0
    let frame = 0
    function tick() {
      const card = first!.getBoundingClientRect()
      const stride = second!.getBoundingClientRect().left - card.left
      if (stride > 0) {
        const current = Math.min(
          winnerIndex,
          Math.floor((marker!.getBoundingClientRect().left - card.left) / stride)
        )
        if (current > previous && !document.hidden) launcherAudio.playSfx('caseReelTick')
        previous = current
      }
      if (previous < winnerIndex) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [stage, reduced])
  const strip = useMemo(() => {
    if (!v.reward) return []
    const reward = v.reward
    const winner: CasePrize =
      reward.type === 'STICKER'
        ? {
            id: reward.itemId,
            name: reward.name!,
            imagePath: reward.imagePath!,
            stickerTier: reward.stickerTier!
          }
        : {
            id: reward.itemId,
            name: reward.name!,
            weaponKey: reward.weaponKey!,
            pricePoints: reward.pricePoints ?? 0
          }
    const pool = item.pool.length ? item.pool : [winner]
    const cards = Array.from({ length: winnerIndex + 8 }, (_, i) =>
      i === winnerIndex ? winner : pool[(i * 7 + Math.floor(i / 3)) % pool.length]
    )
    // Keep the visual sequence stable if the same opening is rendered again.
    const roll = Number.parseInt(reward.id.slice(-8), 16)
    if ('stickerTier' in winner && roll % 4 === 0) {
      const upgrades = pool.filter((prize): prize is CaseSticker =>
        'stickerTier' in prize && prize.stickerTier > winner.stickerTier
      )
      const highestTier = Math.max(...upgrades.map((prize) => prize.stickerTier))
      const rare = upgrades.filter((prize) => prize.stickerTier === highestTier)
      if (rare.length) {
        const offset = (roll & 4) === 0 ? -1 : 1
        cards[winnerIndex + offset] = rare[(roll >>> 3) % rare.length]
      }
    }
    return cards
  }, [item, v.reward])
  const action = (save: boolean, repeat = false) => {
    const id = toast.loading(save && !repeat ? t.saving : t.opening)
    void (save ? cases.acknowledge(repeat, Boolean(item.capsule)) : cases.open())
      .then(() => {
        if (cases.store.getState().view?.reward?.type === 'STICKER' && (!save || repeat))
          void useInventoryStore.getState().load()
        toast.update(id, {
          render: save && !repeat ? t.saved : t.opened,
          type: 'success',
          isLoading: false,
          autoClose: 1800
        })
      })
      .catch((e: unknown) => {
        const msg = String(e)
        toast.update(id, {
          render:
            save && (!repeat || cases.store.getState().view?.stage === 'reward')
              ? t.saveFailed
              : msg.includes('KEY_MISSING')
                ? t.needKey
                : msg.includes('NO_NEW_SKINS')
                  ? t.owned
                  : t.failed,
          type: 'error',
          isLoading: false,
          autoClose: 5500
        })
      })
  }
  return (
    <>
      <ModalDialog
        open
        vguiTitlebar={false}
        label={item.name}
        onClose={() => {
          if (stage === 'inspect') cases.close()
        }}
        className="case-inspection-dialog"
      >
        <section
          data-case-opening
          className="case-view"
          data-capsule={item.capsule || undefined}
          aria-label={item.name}
        >
          <header>
            <h2>{item.name}</h2>
            <Button
              autoFocus
              variant="ghost"
              aria-label={inventoryText('close')}
              disabled={stage !== 'inspect'}
              onClick={cases.close}
            >
              <X size={18} />
            </Button>
          </header>
          <div ref={preview} className="case-stage">
            {!presenting && <CaseScene item={item} pose="closed" reduced={reduced} />}
          </div>

          <dialog
            ref={cinema}
            className="case-cinema"
            data-stage={stage}
            aria-label={item.name}
            onCancel={(event) => event.preventDefault()}
          >
            {presenting && (
              <CaseScene
                item={item}
                reduced={reduced}
                glowColor={v.reward ? rewardRarityColors[rewardRarity(v.reward)] : undefined}
                pose={stage === 'request' ? 'closed' : stage === 'unlock' ? 'unlock' : 'open'}
              />
            )}
            {stage === 'roulette' && (
              <div className="case-reel" aria-label={t.revealing}>
                <div
                  ref={track}
                  className="case-track"
                  style={
                    {
                      '--winner': winnerIndex,
                      '--spin-duration': spinDuration + 'ms'
                    } as CSSProperties
                  }
                >
                  {strip.map((s, i) => (
                    <PrizeCard key={i} prize={s} />
                  ))}
                </div>
                <i />
              </div>
            )}
          </dialog>
          <footer>
            {!isKeylessCapsule(item) && (
              <div className="case-key-label">
                <CaseIcon kind="KEY" item={item} />
                <div>
                  <strong>{item.keyName}</strong>
                  <small>
                    {!item.instanceId
                      ? t.needCase
                      : (item.matchingKeys ?? item.keys)
                        ? '×' + (item.matchingKeys ?? item.keys)
                        : t.needKey}
                  </small>
                </div>
              </div>
            )}
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {stage === 'inspect' && !hasOpeningItems ? checkout : (
              <Button
                disabled={
                  buying ||
                  stage !== 'inspect' ||
                  !hasOpeningItems ||
                  !item.pool.length
                }
                onClick={() => action(false)}
              >
                {isKeylessCapsule(item) ? <PackageOpen size={16} /> : <KeyRound size={16} />}
                {stage === 'roulette'
                  ? t.revealing
                  : stage === 'inspect'
                    ? isKeylessCapsule(item)
                      ? t.openCapsule
                      : t.open
                    : t.opening}
              </Button>
              )}
            </div>
          </footer>
          <h3>{t.contents}</h3>
          {!item.pool.length && <p className="px-4 pb-3 text-sm">{t.emptyPool}</p>}
          <div className="case-pool">
            {contents.map((s) => (
              <PrizeCard
                key={s.id}
                prize={s}
                selected={sticker?.id === s.id}
                onInspect={
                  stage === 'inspect'
                    ? (next) =>
                        setSelection(
                          sticker?.id === next.id ? null : { caseId: item.id, sticker: next }
                        )
                    : undefined
                }
              />
            ))}
          </div>
          {(stage === 'reward' || stage === 'saving') && v.reward && (
            <RewardReveal
              caseReward
              repeatAction={
                nextCase ? { label: t.again, run: () => action(true, true) } : undefined
              }
              receipts={[v.reward]}
              busy={stage === 'saving'}
              onContinue={() => {
                if (stage === 'reward') action(true)
              }}
            />
          )}
        </section>
      </ModalDialog>
      {sticker && (
        <StickerInspectDialog
          key={sticker.id}
          sticker={sticker}
          onClose={() => setSelection(null)}
        />
      )}
    </>
  )
}
