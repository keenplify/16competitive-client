import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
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
import type { CaseSkin, CasePrize } from '../../../../shared/cases'
import type { CaseStore } from './case-store'
import strings from './text.json'
import { rewardRarity, rewardRarityColors } from '../rewards/reward-rarity'
import type { SkinRarity } from '../skins/skin-rarity'
import { useNavigationStore } from '../navigation/navigation.store'
import openScene from './media/dust-open.jpg'
import scene from './media/dust-case.jpg'
import { CaseIcon } from './CaseIcon'
import opening from './media/dust-opening.webm'
import './cases.css'
const spinDuration = 8000
const winnerIndex = 47
function CaseBeacon({ rarity, lit }: { rarity: SkinRarity; lit: boolean }) {
  return (
    <div
      aria-hidden
      className="case-opening-light"
      data-lit={lit}
      style={{ color: rewardRarityColors[rarity] }}
    >
      <div className="case-beacon-rise" />
    </div>
  )
}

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
function SkinCard({ skin }: { skin: CaseSkin }) {
  const stock = bundledWeaponPreview(skin.weaponKey)
  const fallback = stock ? (
    <img src={stock} alt="" className="h-full w-full object-contain" />
  ) : (
    <PackageOpen aria-hidden />
  )
  return (
    <div
      className="case-skin"
      data-tier={skinRarity({ ...skin, pricePCash: null, pointsEnabled: true })}
    >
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
function PrizeCard({ prize }: { prize: CasePrize }) {
  const path = 'imagePath' in prize ? prize.imagePath : undefined
  const image = useInventoryStore((state) => (path ? state.images[path] : undefined))
  useEffect(() => {
    if (path) void ensureStickerArtwork(path).catch(() => undefined)
  }, [path])
  if (!('stickerTier' in prize)) return <SkinCard skin={prize} />
  return (
    <div
      className="case-skin"
      data-tier={skinRarityOrder[prize.stickerTier]}
      style={{ borderColor: rewardRarityColors[skinRarityOrder[prize.stickerTier]] }}
    >
      <div className="case-skin-art">
        {image ? (
          <img src={image} alt="" className="h-full w-full object-contain" />
        ) : (
          <PackageOpen aria-hidden />
        )}
      </div>
      <strong title={prize.name}>{prize.name}</strong>
    </div>
  )
}
export function CaseOpening({ cases }: { cases: CaseStore }) {
  const inventoryText = useInventoryText()
  const v = useStore(cases.store, (s) => s.view)!
  const t = useText()
  const nextCase = useStore(cases.store, cases.nextCase)
  const [litReceipt, setLitReceipt] = useState<string | null>(null)
  const [openSceneReady, setOpenSceneReady] = useState(false)
  const stage = v.stage
  const item = v.item

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const preview = useRef<HTMLDivElement>(null)
  const cinema = useRef<HTMLDialogElement>(null)
  const [expanded, setExpanded] = useState(false)
  const presenting = stage !== 'inspect'
  const lidOpen =
    stage === 'roulette' ||
    stage === 'reward' ||
    stage === 'saving' ||
    (stage === 'unlock' && !!v.reward && litReceipt === v.reward.id)
  useLayoutEffect(() => {
    const dialog = cinema.current
    const origin = preview.current
    if (!presenting || !dialog || !origin) return
    const rect = origin.getBoundingClientRect()
    dialog.showModal()
    const releaseToasts = registerToastDialog(dialog)
    const target = dialog.getBoundingClientRect()
    const zoom = reduced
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
    if (zoom) zoom.onfinish = () => setExpanded(true)
    else setExpanded(true)
    return () => {
      if (zoom) {
        zoom.onfinish = null
        zoom.cancel()
      }
      releaseToasts()
      dialog.close()
      setExpanded(false)
    }
  }, [presenting, reduced])
  useEffect(() => {
    if (stage !== 'unlock' && stage !== 'roulette') return
    const next = stage === 'unlock' ? 'roulette' : 'reward'
    const timer = setTimeout(
      () => cases.advance(stage, next),
      reduced ? 100 : stage === 'unlock' ? 6500 : spinDuration + 500
    )
    return () => clearTimeout(timer)
  }, [stage, cases, reduced])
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
    return Array.from({ length: winnerIndex + 8 }, (_, i) =>
      i === winnerIndex ? winner : pool[(i * 7 + Math.floor(i / 3)) % pool.length]
    )
  }, [item, v.reward])
  const action = (save: boolean, repeat = false, viewSkinId?: string) => {
    const id = toast.loading(save && !repeat ? t.saving : t.opening)
    void (save ? cases.acknowledge(repeat) : cases.open())
      .then(() => {
        if (cases.store.getState().view?.reward?.type === 'STICKER' && (!save || repeat))
          void useInventoryStore.getState().load()
        if (viewSkinId)
          useNavigationStore.getState().openPurchasedItem({ kind: 'skin', id: viewSkinId })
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
    <ModalDialog
      open
      vguiTitlebar={false}
      label={item.name}
      onClose={() => {
        if (stage === 'inspect') cases.close()
      }}
      className="case-inspection-dialog"
    >
      <section data-case-opening className="case-view" aria-label={item.name}>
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
          {item.caseIcon || item.stickerCover ? (
            <CaseIcon kind="CASE" item={item} className="h-full w-full object-contain p-2" />
          ) : (
            <img className="case-scene-media" src={scene} alt="" />
          )}
        </div>
        <dialog
          ref={cinema}
          className="case-cinema"
          data-stage={stage}
          aria-label={item.name}
          onCancel={(event) => event.preventDefault()}
        >
          <img className="case-scene-media" src={scene} alt="" />
          <img
            className="case-scene-media"
            src={openScene}
            alt=""
            style={{ visibility: lidOpen ? 'visible' : 'hidden' }}
            onLoad={() => setOpenSceneReady(true)}
          />
          {(stage === 'unlock' || (lidOpen && !openSceneReady)) &&
            expanded &&
            v.reward &&
            !reduced && (
              <video
                className="case-scene-media"
                src={opening}
                muted
                autoPlay
                playsInline
                onEnded={() => cases.advance('unlock', 'roulette')}
                onError={() => cases.advance('unlock', 'roulette')}
                onTimeUpdate={(event) => {
                  // The hinge lifts at frame 50 in the 24 fps opening film.
                  if (event.currentTarget.currentTime >= 2.24 && litReceipt !== v.reward!.id)
                    setLitReceipt(v.reward!.id)
                }}
              />
            )}
          {v.reward && (
            <CaseBeacon
              key={v.reward.id}
              rarity={rewardRarity(v.reward)}
              lit={stage !== 'unlock' || litReceipt === v.reward.id}
            />
          )}
          {stage === 'roulette' && (
            <div className="case-reel" aria-label={t.revealing}>
              <div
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
          <div className="case-key-label">
            <CaseIcon kind="KEY" item={item} />
            <div>
              <strong>{item.keyName}</strong>
              <small>
                {!item.instanceId ? t.needCase : item.keys ? '×' + item.keys : t.needKey}
              </small>
            </div>
          </div>
          <Button
            disabled={stage !== 'inspect' || !item.instanceId || !item.keys || !item.pool.length}
            onClick={() => action(false)}
          >
            <KeyRound size={16} />
            {stage === 'roulette' ? t.revealing : stage === 'inspect' ? t.open : t.opening}
          </Button>
        </footer>
        <h3>{t.contents}</h3>
        {!item.pool.length && <p className="px-4 pb-3 text-sm">{t.emptyPool}</p>}
        <div className="case-pool">
          {item.pool.map((s) => (
            <PrizeCard key={s.id} prize={s} />
          ))}
        </div>
        {(stage === 'reward' || stage === 'saving') && v.reward && (
          <RewardReveal
            loadoutAction={
              v.reward.type === 'SKIN'
                ? { label: t.viewLoadout, run: () => action(true, false, v.reward!.itemId) }
                : undefined
            }
            repeatAction={nextCase ? { label: t.again, run: () => action(true, true) } : undefined}
            receipts={[v.reward]}
            busy={stage === 'saving'}
            onContinue={() => {
              if (stage === 'reward') action(true)
            }}
          />
        )}
      </section>
    </ModalDialog>
  )
}
