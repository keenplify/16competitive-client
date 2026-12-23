import { RefundAction } from './RefundAction'
import { useRefundEligibilityStore, refundKey } from './refund-eligibility.store'
import { LoadoutGameSwitch } from './LoadoutGameSwitch'
import { useLoadoutGameStore } from './loadout-game.store'
import { supportsWeapon } from '../../../../shared/game-version'
import refundTranslations from './refund-translations.json'
import { useNavigationStore } from '../navigation/navigation.store'
import { stockStickerModel } from '../../../../shared/stock-sticker-models'
import { stockCharacterPreview, stockWeaponPreview } from './stock-weapon-preview'
import { useItemContextMenu } from '../inventory/use-item-context-menu'
import { useInventoryStore } from '../inventory/inventory.store'
import { useInventoryText } from '../inventory/inventory-i18n'
import { createPortal } from 'react-dom'
import { MusicKitInventory, MusicKitSlot } from './MusicKitLoadout'
import { useMusicKitsStore } from './music-kits.store'
import { STOCK_CHARACTERS } from '../../../../shared/skins'
import { stockCharacterPortraits } from './stock-character-portraits'
import { isCharacterModel } from './skin-model-presentation'
import { CharacterPanel } from './CharacterPanel'
import { useCharacterLoadoutStore } from './character-loadout.store'
import { useTranslation } from '../i18n/i18n'
import { Check, Crosshair, LoaderCircle, Eye, EyeOff, Paintbrush, Users } from 'lucide-react'
import { useEffect, useRef, useState, type JSX } from 'react'
import { twMerge } from 'tailwind-merge'
import type { OwnedSkin, SkinResaleQuote } from '../../../../shared/skins'
import { Button } from '../../components/ui/Button'
import { useMatchmakingStore } from '../matchmaking/matchmaking.store'
import { useAuthStore } from '../auth/auth.store'
import { useLobbyLoadoutStore } from '../party/lobby-loadout.store'
import { toast } from 'react-toastify'
import { useGameSettingsStore } from '../settings/game-settings.store'
import { SkinCardPreview, SkinPreview } from './ShopPage'
import { SkinModelThumbnail } from './SkinModelThumbnail'
import { skinPreviewRevision } from '../../../../shared/skins'
import { SellConfirmModal } from './SellConfirmModal'
import {
  GRENADE_WEAPON_KEYS,
  KNIFE_WEAPON_KEY,
  WEAPON_CATEGORIES,
  weaponCategory,
  weaponCategoryLabel,
  type WeaponCategory
} from './weapon-categories'
import { isWebRuntime } from '../../web-runtime'

type Team = 'ct' | 't'
type LoadoutGroup = Exclude<
  WeaponCategory,
  'all' | 'grenades' | 'knives' | 'player_ct' | 'player_t'
>

const loadoutGroups: Record<Team, Record<LoadoutGroup, string[]>> = {
  ct: {
    pistols: ['usp', 'p228', 'deagle', 'fiveseven'],
    shotguns: ['m3', 'xm1014'],
    smgs: ['tmp', 'mp5navy', 'ump45', 'p90'],
    rifles: ['famas', 'm4a1', 'aug'],
    snipers: ['scout', 'awp', 'sg550'],
    heavy: ['m249']
  },
  t: {
    pistols: ['glock18', 'p228', 'deagle', 'elite'],
    shotguns: ['m3', 'xm1014'],
    smgs: ['mac10', 'mp5navy', 'ump45', 'p90'],
    rifles: ['galil', 'ak47', 'sg552'],
    snipers: ['scout', 'awp', 'g3sg1'],
    heavy: ['m249']
  }
}

const loadoutGroupOrder: LoadoutGroup[] = [
  'pistols',
  'shotguns',
  'smgs',
  'rifles',
  'snipers',
  'heavy'
]

const loadoutGroupLabels: Record<LoadoutGroup, string> = {
  pistols: weaponCategoryLabel('pistols'),
  shotguns: weaponCategoryLabel('shotguns'),
  smgs: weaponCategoryLabel('smgs'),
  rifles: weaponCategoryLabel('rifles'),
  snipers: weaponCategoryLabel('snipers'),
  heavy: weaponCategoryLabel('heavy')
}

const displayWeapon = (key: string): string =>
  key
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .replace('Ak47', 'AK-47')
    .replace('M4a1', 'M4A1')
    .replace('Usp', 'USP')
    .replace('Awp', 'AWP')
    .replace('Mp9', 'MP9')
    .replace('Mac10', 'MAC-10')
    .replace('Glock18', 'Glock 18')
    .replace('Mp5navy', 'MP5-N')
    .replace('Sg552', 'SG 552')
    .replace('Sg550', 'SG 550')
    .replace('G3sg1', 'G3/SG-1')
    .replace('M249', 'M249')
    .replace('Hegrenade', 'HE Grenade')
    .replace('Smokegrenade', 'Smoke Grenade')

const defaultPlayerModelPath = (weaponKey: string): string =>
  `p_${weaponKey === 'mp5navy' ? 'mp5' : weaponKey}.mdl`

const errorText = (reason: unknown): string =>
  reason instanceof Error ? reason.message : 'Could not update your loadout.'

export function SkinsPage(props: { toolbarTarget?: HTMLElement | null }): JSX.Element {
  const game = useLoadoutGameStore((s) => s.game)
  return <GameSkinsPage key={game} {...props} />
}
function GameSkinsPage({ toolbarTarget }: { toolbarTarget?: HTMLElement | null }): JSX.Element {
  const game = useLoadoutGameStore((s) => s.game)
  const musicFilter = useMusicKitsStore((s) => s.filterTeam !== null)
  const setMusicFilter = useMusicKitsStore((s) => s.setFilterTeam)
  const musicSnapshot = useMusicKitsStore((s) => s.snapshot)
  const musicPending = useMusicKitsStore((s) => s.pending)
  useEffect(() => {
    void useMusicKitsStore.getState().load()
    void useInventoryStore.getState().load()
  }, [])
  const webMode = isWebRuntime()
  const [skins, setSkins] = useState<OwnedSkin[]>([])
  useEffect(() => {
    void useRefundEligibilityStore.getState().load(skins)
  }, [skins])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [changingId, setChangingId] = useState<string | null>(null)
  const [previewSkin, setPreviewSkin] = useState<OwnedSkin['skin'] | null>(null)
  const purchased = useNavigationStore((s) => s.purchasedItem)
  useEffect(() => {
    if (purchased?.kind !== 'skin') return
    const item = skins.find((i) => i.skin.id === purchased.id)
    if (!item) return
    // Synchronize the purchase navigation request after inventory has loaded.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreviewSkin(item.skin)
    useNavigationStore.setState({ purchasedItem: null })
  }, [purchased, skins])
  const [sale, setSale] = useState<{ owned: OwnedSkin; quote: SkinResaleQuote } | null>(null)
  const [quotingId, setQuotingId] = useState<string | null>(null)
  const [selling, setSelling] = useState(false)
  const { t, language } = useTranslation()
  const refundText = refundTranslations[language]
  const inventoryText = useInventoryText()
  const team = useCharacterLoadoutStore((state) => state.team)
  const setTeam = useCharacterLoadoutStore((state) => state.selectTeam)
  const stockCharacters = useCharacterLoadoutStore((state) => state.stock)
  const partyModel = useLobbyLoadoutStore((state) => state.playerModel)
  const partyPending = useCharacterLoadoutStore((state) => state.partyPending)
  const showCharacterInParty = (side: Team): void => {
    const custom = equippedByWeapon.get(`player_${side}`)?.skin
    const path = custom
      ? `skin:${custom.id}`
      : `player/${stockCharacters[side]}/${stockCharacters[side]}.mdl`
    void useCharacterLoadoutStore
      .getState()
      .showInParty(path)
      .then(() => toast.success(t('character.partyChanged')))
      .catch(() => toast.error(t('character.error')))
  }
  const characterPending = useCharacterLoadoutStore((state) => state.pending)
  const [category, setCategory] = useState<WeaponCategory>('all')
  const picker = useRef<HTMLElement>(null)
  const [selectedStock, setSelectedStock] = useState<string | null>(null)
  const [selectedWeapon, setSelectedWeapon] = useState<string | null>(null)
  const [unequippingTeam, setUnequippingTeam] = useState(false)
  const [lobbyWeaponId, setLobbyWeaponId] = useState<string | null>(null)
  const [lobbyWeaponKey, setLobbyWeaponKey] = useState<string | null>(null)
  const [lobbyWeaponSkinId, setLobbyWeaponSkinId] = useState<string | null>(null)
  const queueStatus = useMatchmakingStore((state) => state.queueStatus)
  const playerId = useAuthStore((state) => state.session?.player.id)
  const updateLobbyWeapon = useLobbyLoadoutStore((state) => state.setWeapon)
  const loadoutLocked = [
    'match_found',
    'ready_check',
    'countdown',
    'starting_server',
    'server_ready'
  ].includes(queueStatus)

  const pendingRefresh = useRef<symbol | null>(null)
  const refresh = (showLoading = true, manual = false): void => {
    if (pendingRefresh.current) return
    const request = Symbol()
    pendingRefresh.current = request
    if (showLoading) setStatus('loading')
    const getLobbyLoadout = window.api.skins.getLobbyLoadout
    const load = Promise.all([
      window.api.skins.mine(game),
      getLobbyLoadout?.() ??
        Promise.resolve({
          ctCharacter: 'gign',
          tCharacter: 'terror',
          playerModel: 'player/gign/gign.mdl',
          weaponSkinId: null,
          weaponKey: 'ak47',
          weaponModelPath: null
        })
    ])
    if (manual) {
      void toast
        .promise(load, {
          pending: inventoryText('pending'),
          success: inventoryText('done'),
          error: inventoryText('loadoutUnavailable')
        })
        .catch(() => {})
    }
    void load.then(
      ([inventory, lobbyLoadout]) => {
        if (pendingRefresh.current !== request) return
        pendingRefresh.current = null
        useCharacterLoadoutStore
          .getState()
          .setStock(lobbyLoadout.ctCharacter, lobbyLoadout.tCharacter)
        setSkins(inventory)
        setLobbyWeaponKey(lobbyLoadout.weaponKey)
        setLobbyWeaponSkinId(lobbyLoadout.weaponSkinId)
        updateLobbyWeapon(
          lobbyLoadout.weaponKey,
          lobbyLoadout.weaponModelPath,
          lobbyLoadout.weaponSkinId
        )
        setStatus('ready')
      },
      () => {
        if (pendingRefresh.current !== request) return
        pendingRefresh.current = null
        setStatus((previous) => (previous === 'ready' && !showLoading ? 'ready' : 'error'))
        if (!showLoading)
          toast.error(inventoryText('loadoutUnavailable'), { toastId: 'loadout-refresh' })
      }
    )
  }

  useEffect(() => {
    let mounted = true
    void Promise.resolve().then(() => {
      if (mounted) refresh()
    })
    const onFocus = (): void => refresh(false)
    window.addEventListener('focus', onFocus)
    return () => {
      mounted = false
      pendingRefresh.current = null
      window.removeEventListener('focus', onFocus)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerId, game])

  const equippedByWeapon = new Map(
    skins.filter((owned) => owned.equippedAt).map((owned) => [owned.skin.weaponKey, owned])
  )
  const teamWeaponKeys = new Set(
    [...Object.values(loadoutGroups[team]).flat(), ...GRENADE_WEAPON_KEYS, KNIFE_WEAPON_KEY].filter(
      (key) => supportsWeapon(game, key)
    )
  )
  const stockWeapons = [...teamWeaponKeys].filter(
    (key) =>
      (category === 'all' || weaponCategory(key) === category) &&
      (!selectedWeapon || key === selectedWeapon)
  )
  const filteredSkins = skins
    .filter(
      (owned) =>
        (category === 'player_ct' || category === 'player_t'
          ? true
          : teamWeaponKeys.has(owned.skin.weaponKey) ||
            owned.skin.weaponKey === `player_${team}`) &&
        (category === 'all' || weaponCategory(owned.skin.weaponKey) === category) &&
        (!selectedWeapon || owned.skin.weaponKey === selectedWeapon)
    )
    .sort((a, b) => Number(!!b.equippedAt) - Number(!!a.equippedAt))
  const showCharacterRow =
    (category === 'all' || category === 'player_ct' || category === 'player_t') && !selectedWeapon
  const characterRowTeam: Team =
    category === 'player_ct' ? 'ct' : category === 'player_t' ? 't' : team
  // Owned character models sit beside the stock ones, not in the item grid below.
  const characterRowSkins = showCharacterRow
    ? filteredSkins.filter((owned) => owned.skin.weaponKey === `player_${characterRowTeam}`)
    : []
  const gridSkins = showCharacterRow
    ? filteredSkins.filter((owned) => !isCharacterModel(owned.skin.weaponKey))
    : filteredSkins
  const equippedForTeam = skins.filter(
    (owned) => owned.equippedAt && teamWeaponKeys.has(owned.skin.weaponKey)
  )

  const selectTeam = (nextTeam: Team, clearMusic = false): void => {
    setMusicFilter(clearMusic ? null : musicFilter ? nextTeam : null)
    setTeam(nextTeam)
    setSelectedStock(null)
    setCategory('all')
    setSelectedWeapon(null)
  }

  const selectLoadoutWeapon = (weaponKey: string): void => {
    setMusicFilter(null)
    setSelectedWeapon(weaponKey)
    setCategory('all')
  }

  const setLobbyWeapon = (owned: OwnedSkin): void => {
    if (webMode || loadoutLocked || lobbyWeaponId || lobbyWeaponSkinId === owned.skin.id) return
    setLobbyWeaponId(owned.skin.id)
    void window.api.skins
      .setLobbyWeapon(owned.skin.id)
      .then(() => Promise.all([window.api.skins.mine(game), window.api.skins.getLobbyLoadout()]))
      .then(([inventory, lobbyLoadout]) => {
        setSkins(inventory)
        setLobbyWeaponKey(lobbyLoadout.weaponKey)
        setLobbyWeaponSkinId(lobbyLoadout.weaponSkinId)
        updateLobbyWeapon(
          lobbyLoadout.weaponKey,
          lobbyLoadout.weaponModelPath,
          lobbyLoadout.weaponSkinId
        )
        toast.success(t('character.partyWeaponChanged'))
      })
      .catch((reason: unknown) => toast.error(errorText(reason)))
      .finally(() => setLobbyWeaponId(null))
  }

  const setDefaultLobbyWeapon = (weaponKey: string): void => {
    if (webMode || loadoutLocked || lobbyWeaponId) return
    setLobbyWeaponId(weaponKey)
    void window.api.skins
      .setLobbyWeaponKey(weaponKey)
      .then(() => {
        setLobbyWeaponKey(weaponKey)
        setLobbyWeaponSkinId(null)
        updateLobbyWeapon(weaponKey, null, null)
        toast.success(t('character.partyWeaponChanged'))
      })
      .catch((reason: unknown) => toast.error(errorText(reason)))
      .finally(() => setLobbyWeaponId(null))
  }

  const setEquipped = (owned: OwnedSkin): void => {
    if (loadoutLocked) return
    setChangingId(owned.skin.id)
    const request = owned.equippedAt
      ? window.api.skins.unequip(owned.skin.id, game)
      : window.api.skins.equip(owned.skin.id, game)
    const feedback = toast.loading(inventoryText('pending'))
    void request
      .then(() => window.api.skins.mine(game))
      .then((inventory) => {
        setSkins(inventory)
        setStatus('ready')
        toast.update(feedback, {
          render: inventoryText('done'),
          type: 'success',
          isLoading: false,
          autoClose: 3000
        })
      })
      .catch(() =>
        toast.update(feedback, {
          render: inventoryText('error'),
          type: 'error',
          isLoading: false,
          autoClose: 5000
        })
      )
      .finally(() => setChangingId(null))
  }

  const unequipAllForTeam = (): void => {
    if (
      loadoutLocked ||
      (equippedForTeam.length === 0 && !musicSnapshot?.equipped[team]) ||
      unequippingTeam ||
      musicPending
    )
      return
    setUnequippingTeam(true)
    void Promise.all([
      ...equippedForTeam.map((owned) => window.api.skins.unequip(owned.skin.id, game)),
      window.api.skins.musicEquip(null, team).then(() => useMusicKitsStore.getState().load())
    ])
      .then(() => window.api.skins.mine(game))
      .then((inventory) => setSkins(inventory))
      .catch((reason: unknown) => toast.error(errorText(reason)))
      .finally(() => setUnequippingTeam(false))
  }

  const requestSale = (owned: OwnedSkin): void => {
    if (loadoutLocked || quotingId || selling) return
    setQuotingId(owned.skin.id)
    const feedback = toast.loading(inventoryText('pending'))
    void window.api.skins
      .resaleQuote(owned.skin.id)
      .then((quote) => {
        setSale({ owned, quote })
        toast.update(feedback, {
          render: refundText.confirm,
          type: 'success',
          isLoading: false,
          autoClose: 2000
        })
      })
      .catch(() =>
        toast.update(feedback, {
          render: refundText.failed,
          type: 'error',
          isLoading: false,
          autoClose: 6000
        })
      )
      .finally(() => setQuotingId(null))
  }

  const confirmSale = (): void => {
    if (!sale || selling) return
    setSelling(true)
    const feedback = toast.loading(refundText.pending)
    const { owned, quote } = sale
    void window.api.skins
      .sell(owned.skin.id, quote)
      .then((result) => {
        setSkins((current) => current.filter((item) => item.skin.id !== owned.skin.id))
        setSale(null)
        if (result.currency === 'POINTS') useAuthStore.getState().setPoints(result.balance)
        toast.update(feedback, {
          render: refundText.success,
          type: 'success',
          isLoading: false,
          autoClose: 4000
        })
        void Promise.all([window.api.skins.mine(game), window.api.skins.getLobbyLoadout()])
          .then(([inventory, lobbyLoadout]) => {
            setSkins(inventory)
            setLobbyWeaponKey(lobbyLoadout.weaponKey)
            setLobbyWeaponSkinId(lobbyLoadout.weaponSkinId)
            updateLobbyWeapon(
              lobbyLoadout.weaponKey,
              lobbyLoadout.weaponModelPath,
              lobbyLoadout.weaponSkinId
            )
          })
          .catch((reason: unknown) => toast.error(errorText(reason)))
      })
      .catch(() =>
        toast.update(feedback, {
          render: refundText.failed,
          type: 'error',
          isLoading: false,
          autoClose: 6000
        })
      )
      .finally(() => setSelling(false))
  }

  const renderLoadoutCard = (weaponKey: string): JSX.Element => {
    const equipped = equippedByWeapon.get(weaponKey)
    const lobbySelected =
      lobbyWeaponKey === weaponKey &&
      (equipped ? lobbyWeaponSkinId === equipped.skin.id : lobbyWeaponSkinId === null)
    return (
      <LoadoutWeaponCard
        key={weaponKey}
        weaponKey={weaponKey}
        equipped={equipped}
        selected={selectedWeapon === weaponKey}
        lobbySelected={lobbySelected}
        lobbyWeaponId={lobbyWeaponId}
        loadoutLocked={loadoutLocked}
        canChangeLobbyWeapon={!webMode}
        onSetLobbyWeapon={setLobbyWeapon}
        onSetDefaultLobbyWeapon={setDefaultLobbyWeapon}
        onSelect={() => selectLoadoutWeapon(weaponKey)}
        onPreview={() =>
          setPreviewSkin(
            equipped?.skin ??
              stockWeaponPreview(
                weaponKey,
                inventoryText('stockWeapon').replace('{{weapon}}', displayWeapon(weaponKey)),
                game
              )
          )
        }
      />
    )
  }

  if (status === 'loading') {
    return (
      <div className="flex min-h-72 items-center justify-center" role="status">
        <LoaderCircle className="size-7 animate-spin text-sky-300" />
      </div>
    )
  }

  if (status === 'error')
    return (
      <div className="flex min-h-72 flex-col items-center justify-center gap-3">
        <p role="alert">{inventoryText('loadoutUnavailable')}</p>
        <Button variant="ghost" onClick={() => refresh(true, true)}>
          {inventoryText('retry')}
        </Button>
      </div>
    )
  const previewCharacter =
    previewSkin && ['player_ct', 'player_t'].includes(previewSkin.weaponKey)
      ? skins.find(({ skin }) => skin.id === previewSkin.id)
      : undefined
  const loadoutActions = (
    <div className="flex items-center gap-2">
      <Button
        className="h-8 w-32 rounded-none bg-transparent px-2.5 text-[9px] text-rose-300 hover:bg-transparent hover:text-rose-200 disabled:bg-transparent"
        variant="ghost"
        disabled={
          loadoutLocked ||
          unequippingTeam ||
          musicPending ||
          (equippedForTeam.length === 0 && !musicSnapshot?.equipped[team])
        }
        onClick={unequipAllForTeam}
      >
        <span className="mr-1 inline-flex size-3 shrink-0">
          {unequippingTeam ? (
            <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />
          ) : (
            <EyeOff className="size-3" aria-hidden="true" />
          )}
        </span>
        {t(unequippingTeam ? 'music.unequipping' : 'music.unequipAll')}
      </Button>
      <LoadoutGameSwitch disabled={!!changingId || unequippingTeam || loadoutLocked} />
    </div>
  )
  const teamTabs = (
    <div
      className="grid grid-cols-2 border border-white/15 bg-black/25 p-1"
      role="tablist"
      aria-label={t('music.loadoutTeam')}
    >
      {(['ct', 't'] as const).map((id) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={team === id}
          disabled={loadoutLocked || unequippingTeam}
          className={twMerge(
            'min-w-0 px-1 py-2 text-xs font-bold tracking-wide focus-visible:outline-2 focus-visible:outline-sky-300',
            team === id
              ? id === 'ct'
                ? 'bg-sky-400 text-sky-950'
                : 'bg-amber-300 text-amber-950'
              : 'text-neutral-400 hover:text-white'
          )}
          onClick={() => selectTeam(id)}
        >
          {t(id === 'ct' ? 'music.equipCt' : 'music.equipT')}
        </button>
      ))}
    </div>
  )
  return (
    <section className="loadout-page mt-6 flex min-h-[calc(100vh-15rem)] flex-col bg-[#080a0e]">
      <section className="loadout-equipped min-h-[26rem] flex-[3] border border-white/10 bg-[radial-gradient(circle_at_48%_0%,rgba(56,189,248,0.12),transparent_45%),linear-gradient(125deg,#111722,#080a0e)] p-4 sm:p-5">
        {toolbarTarget ? (
          createPortal(loadoutActions, toolbarTarget)
        ) : (
          <div className="mb-3 flex justify-end">{loadoutActions}</div>
        )}
        <div className="loadout-stage mt-4 grid grid-cols-[minmax(140px,0.8fr)_minmax(0,4.8fr)] items-stretch gap-2 lg:gap-4">
          <div className="order-1 min-w-0 self-start">
            <div className="mb-2">{teamTabs}</div>
            <CharacterPanel
              showPartyAction={game === 'cs16'}
              key={team}
              team={team}
              partyPending={partyPending}
              partySelected={
                partyModel ===
                (equippedByWeapon.get(`player_${team}`)
                  ? `skin:${equippedByWeapon.get(`player_${team}`)!.skin.id}`
                  : `player/${stockCharacters[team]}/${stockCharacters[team]}.mdl`)
              }
              onShowInParty={() => showCharacterInParty(team)}
              model={stockCharacters[team]}
              skin={equippedByWeapon.get(`player_${team}`)?.skin}
              selected={category === `player_${team}` && !musicFilter}
              disabled={loadoutLocked}
              onSelect={() => {
                selectTeam(team, true)
                setCategory(`player_${team}`)
                picker.current?.focus()
              }}
              footer={
                game === 'cs16' && (
                  <MusicKitSlot
                    team={team}
                    className="mt-0"
                    disabled={loadoutLocked || unequippingTeam}
                    onSelect={() => {
                      selectTeam(team)
                      setMusicFilter(team)
                    }}
                  />
                )
              }
            />
          </div>
          <div className="order-2 min-w-0">
            {' '}
            <div className="loadout-center min-w-0">
              <div className="loadout-groups grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8">
                {loadoutGroupOrder.map((group) => (
                  <section key={group} className="loadout-group flex h-full flex-col">
                    <h3 className="mb-2 text-[10px] font-bold tracking-[0.16em] text-neutral-500 uppercase">
                      {loadoutGroupLabels[group]}
                    </h3>
                    <div className="space-y-1.5">
                      {loadoutGroups[team][group]
                        .filter((key) => supportsWeapon(game, key))
                        .map((weaponKey) => renderLoadoutCard(weaponKey))}
                    </div>
                  </section>
                ))}
                <section className="loadout-group flex h-full flex-col">
                  <h3 className="mb-2 text-[10px] font-bold tracking-[0.16em] text-neutral-500 uppercase">
                    {weaponCategoryLabel('grenades')}
                  </h3>
                  <div className="space-y-1.5">
                    {GRENADE_WEAPON_KEYS.map((weaponKey) => renderLoadoutCard(weaponKey))}
                  </div>
                </section>
                <section className="loadout-group flex h-full flex-col">
                  <h3 className="mb-2 text-[10px] font-bold tracking-[0.16em] text-neutral-500 uppercase">
                    {weaponCategoryLabel('knives')}
                  </h3>
                  <div className="space-y-1.5">{renderLoadoutCard(KNIFE_WEAPON_KEY)}</div>
                </section>
              </div>
            </div>
          </div>
        </div>
      </section>

      {
        <section
          ref={picker}
          tabIndex={-1}
          aria-label={t('character.select')}
          className="flex-[1] border-t border-white/10 bg-[#080a0e] p-4"
        >
          <header className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2" aria-label="Filter inventory by weapon type">
              {WEAPON_CATEGORIES.filter(
                ({ id }) => id !== (team === 'ct' ? 'player_t' : 'player_ct')
              ).map(({ id, label }) => (
                <Button
                  key={id}
                  className={twMerge(
                    'h-8 px-3 text-xs',
                    category === id && !selectedWeapon && !musicFilter && 'ring-1 ring-sky-300'
                  )}
                  variant={category === id && !selectedWeapon && !musicFilter ? 'primary' : 'ghost'}
                  onClick={() => {
                    setMusicFilter(null)
                    setCategory(id)
                    setSelectedWeapon(null)
                  }}
                >
                  {id === 'all'
                    ? t('character.all')
                    : id === 'player_ct'
                      ? t('character.ct')
                      : id === 'player_t'
                        ? t('character.t')
                        : label}
                </Button>
              ))}
              <Button
                className="h-8 px-3 text-xs"
                variant={musicFilter ? 'primary' : 'ghost'}
                onClick={() => {
                  setSelectedWeapon(null)
                  setMusicFilter(team)
                }}
              >
                {t('music.item')}
              </Button>
            </div>
            {selectedWeapon && (
              <Button
                className="h-8 px-3 text-xs"
                variant="ghost"
                onClick={() => setSelectedWeapon(null)}
              >
                Showing: {displayWeapon(selectedWeapon)} ×
              </Button>
            )}
          </header>
          {musicFilter ? (
            <MusicKitInventory team={team} disabled={loadoutLocked || unequippingTeam} />
          ) : (
            <>
              {showCharacterRow && (
                <div className="mt-4 flex flex-wrap gap-3">
                  {STOCK_CHARACTERS[characterRowTeam].map((model) => {
                    const modelTeam = characterRowTeam
                    const active =
                      stockCharacters[modelTeam] === model &&
                      !equippedByWeapon.has(`player_${modelTeam}`)
                    return (
                      <div
                        key={model}
                        className={twMerge(
                          'w-44 max-w-full flex-none border border-white/15 p-3',
                          (selectedStock === model || active) && 'border-sky-300 bg-sky-300/10'
                        )}
                      >
                        <button
                          type="button"
                          aria-label={`${inventoryText('preview')}: ${model.toUpperCase()}`}
                          onClick={() =>
                            setPreviewSkin(stockCharacterPreview(modelTeam, model, game))
                          }
                          className="block w-full text-left"
                        >
                          <span className="block h-64">
                            {/* Rendered like an owned character card, so both show the same close-up. */}
                            <SkinModelThumbnail
                              cacheKey={`stock-character:v2:${model}`}
                              weaponKey={`player_${modelTeam}`}
                              modelPath={`player/${model}/${model}.mdl`}
                              fallback={
                                <img
                                  src={stockCharacterPortraits[model]}
                                  className="h-full w-full object-contain p-1"
                                  alt=""
                                  draggable={false}
                                />
                              }
                            />
                          </span>
                          <span className="block text-sm font-bold">{model.toUpperCase()}</span>
                        </button>
                        <Button
                          className="mt-2 h-9 w-full"
                          variant={active ? 'ghost' : 'primary'}
                          disabled={
                            active ||
                            loadoutLocked ||
                            characterPending ||
                            changingId !== null ||
                            unequippingTeam
                          }
                          onClick={() => {
                            setSelectedStock(model)
                            void toast
                              .promise(
                                useCharacterLoadoutStore
                                  .getState()
                                  .equipStock(modelTeam, model, game)
                                  .then(() => window.api.skins.mine(game))
                                  .then(setSkins),
                                {
                                  pending: inventoryText('pending'),
                                  success: inventoryText('done'),
                                  error: t('character.error')
                                }
                              )
                              .catch(() => undefined)
                          }}
                        >
                          {inventoryText(active ? 'equipped' : 'equip')}
                        </Button>
                      </div>
                    )
                  })}
                  {characterRowSkins.map((owned) => (
                    <InventoryCard
                      key={owned.skin.id}
                      layout="character"
                      owned={owned}
                      changing={
                        loadoutLocked || unequippingTeam || characterPending || changingId !== null
                      }
                      selling={selling || quotingId !== null}
                      onEquip={() => setEquipped(owned)}
                      onSell={() => requestSale(owned)}
                      onPreview={() => setPreviewSkin(owned.skin)}
                    />
                  ))}
                </div>
              )}
              {gridSkins.length === 0 && stockWeapons.length === 0 ? (
                category !== 'all' && category !== 'player_ct' && category !== 'player_t' ? (
                  <p className="py-8 text-center text-sm text-neutral-500">
                    No unlocked skins for this weapon.
                  </p>
                ) : null
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {gridSkins.map((owned) => (
                    <InventoryCard
                      key={owned.skin.id}
                      owned={owned}
                      changing={
                        loadoutLocked || unequippingTeam || characterPending || changingId !== null
                      }
                      selling={selling || quotingId !== null}
                      onEquip={() => setEquipped(owned)}
                      onSell={() => requestSale(owned)}
                      onPreview={() => setPreviewSkin(owned.skin)}
                    />
                  ))}
                  {stockWeapons.map((weaponKey) => (
                    <StockWeaponCard
                      key={weaponKey}
                      weaponKey={weaponKey}
                      equipped={!equippedByWeapon.has(weaponKey)}
                      changing={loadoutLocked || unequippingTeam || changingId !== null}
                      onEquip={() => {
                        const equipped = equippedByWeapon.get(weaponKey)
                        if (equipped) setEquipped(equipped)
                      }}
                      onPreview={() =>
                        setPreviewSkin(
                          stockWeaponPreview(
                            weaponKey,
                            inventoryText('stockWeapon').replace(
                              '{{weapon}}',
                              displayWeapon(weaponKey)
                            ),
                            game
                          )
                        )
                      }
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      }
      {previewSkin && (
        <>
          <SkinPreview
            key={previewSkin.id}
            action={
              previewCharacter && (
                <Button
                  disabled={
                    !!previewCharacter.equippedAt ||
                    loadoutLocked ||
                    changingId !== null ||
                    characterPending ||
                    unequippingTeam
                  }
                  onClick={() => setEquipped(previewCharacter)}
                >
                  {inventoryText(previewCharacter.equippedAt ? 'equipped' : 'equip')}
                </Button>
              )
            }
            skin={previewSkin}
            stock={previewSkin.id.startsWith('stock:')}
            stickerTargetKey={
              previewSkin.id.startsWith('stock:') ? previewSkin.id : `skin:${previewSkin.id}`
            }
            onClose={() => setPreviewSkin(null)}
          />
        </>
      )}
      {sale && (
        <SellConfirmModal
          skinName={sale.owned.skin.name}
          quote={sale.quote}
          busy={selling}
          onClose={() => setSale(null)}
          onConfirm={confirmSale}
        />
      )}
    </section>
  )
}

function InventoryCard({
  owned,
  changing,
  selling,
  onEquip,
  onSell,
  onPreview,
  layout = 'grid'
}: {
  owned: OwnedSkin
  changing: boolean
  selling: boolean
  onEquip: () => void
  onSell: () => void
  onPreview: () => void
  layout?: 'grid' | 'character'
}): JSX.Element {
  const character = layout === 'character'
  const inventoryText = useInventoryText()
  const { language } = useTranslation()
  const refundText = refundTranslations[language]
  const customize = () =>
    useInventoryStore
      .getState()
      .selectWeapon({ key: `skin:${owned.skin.id}`, skinId: owned.skin.id, name: owned.skin.name })
  const menu = useItemContextMenu(
    inventoryText('preview'),
    onPreview,
    false,
    undefined,
    [
      {
        label: inventoryText('customize'),
        icon: Paintbrush,
        action: customize,
        disabled: !stockStickerModel(owned.skin.weaponKey)
      }
    ],
    Eye
  )
  const eligibility = useRefundEligibilityStore(
    (state) => state.entries[refundKey(owned)] ?? 'checking'
  )
  const refundReason = eligibility === 'eligible' ? null : refundText[eligibility]
  const equipped = owned.equippedAt !== null
  return (
    <article
      onContextMenu={menu.onContextMenu}
      onKeyDown={menu.onKeyDown}
      tabIndex={0}
      className={twMerge(
        'flex min-h-56 flex-col border border-white/10 bg-neutral-900/90 p-4',
        character && 'w-44 max-w-full flex-none border-white/15 p-3',
        character && equipped && 'border-sky-300 bg-sky-300/10'
      )}
    >
      {menu.menu}
      <SkinCardPreview
        skin={owned.skin}
        owned
        onOpen={onPreview}
        className={character ? 'mb-0 h-64 border-0 bg-none' : undefined}
      />
      {!character && (
        <p className="text-[10px] font-bold tracking-[0.16em] text-sky-400 uppercase">
          {owned.skin.weaponKey}
        </p>
      )}
      {(owned.reviewOnly || owned.skin.status === 'DRAFT') && (
        <p className="text-xs text-amber-200">Custom games only</p>
      )}
      <h3 className={twMerge('mt-1 text-sm font-semibold', character && 'truncate font-bold')}>
        {owned.skin.name}
      </h3>
      <div
        className={twMerge(
          'mt-auto flex justify-end gap-2 border-t border-white/10 pt-3',
          character && 'flex-col-reverse gap-1 border-0 pt-2'
        )}
      >
        {!owned.reviewOnly && owned.skin.status !== 'DRAFT' && (
          <RefundAction
            label={refundText.refund}
            reason={refundReason}
            pending={selling}
            disabled={changing || selling}
            onClick={onSell}
            className={character ? 'w-full justify-center' : undefined}
          />
        )}
        <Button
          className={twMerge('h-8 min-w-28 px-3 text-xs', character && 'h-9 w-full')}
          variant={equipped ? 'ghost' : 'primary'}
          disabled={changing}
          onClick={onEquip}
        >
          {changing ? (
            <LoaderCircle className="size-3.5 animate-spin" aria-label={inventoryText('pending')} />
          ) : equipped ? (
            <>
              <EyeOff className="mr-1 size-3.5" aria-hidden="true" /> {inventoryText('equipped')}
            </>
          ) : (
            <>
              <Eye className="mr-1 size-3.5" aria-hidden="true" /> {inventoryText('equip')}
            </>
          )}
        </Button>
      </div>
    </article>
  )
}

function LoadoutWeaponCard({
  weaponKey,
  equipped,
  selected,
  lobbySelected,
  lobbyWeaponId,
  loadoutLocked,
  canChangeLobbyWeapon,
  onSetLobbyWeapon,
  onSetDefaultLobbyWeapon,
  onSelect,
  onPreview
}: {
  weaponKey: string
  equipped: OwnedSkin | undefined
  selected: boolean
  lobbySelected: boolean
  lobbyWeaponId: string | null
  loadoutLocked: boolean
  canChangeLobbyWeapon: boolean
  onSetLobbyWeapon: (owned: OwnedSkin) => void
  onSetDefaultLobbyWeapon: (weaponKey: string) => void
  onSelect: () => void
  onPreview: () => void
}): JSX.Element {
  const inventoryText = useInventoryText()
  const menu = useItemContextMenu(
    inventoryText('preview'),
    onPreview,
    false,
    undefined,
    [
      {
        label: inventoryText('customize'),
        icon: Paintbrush,
        action: () =>
          useInventoryStore.getState().selectWeapon(
            equipped
              ? {
                  key: `skin:${equipped.skin.id}`,
                  name: equipped.skin.name,
                  skinId: equipped.skin.id
                }
              : { key: `stock:${weaponKey}`, name: inventoryText('stock') }
          ),
        disabled: !stockStickerModel(weaponKey)
      }
    ],
    Eye
  )
  const lobbyButtonLabel = lobbySelected ? 'Shown in your lobby' : 'Show this weapon in your lobby'
  return (
    <div
      onContextMenu={menu.onContextMenu}
      onKeyDown={menu.onKeyDown}
      className={twMerge(
        'loadout-weapon-card group relative grid w-full grid-rows-[5rem_2rem] gap-1 border bg-black/35 p-1.5 text-left transition hover:border-sky-300/70 hover:bg-sky-400/10',
        selected ? 'border-sky-300 bg-sky-400/15 ring-1 ring-sky-300/50' : 'border-white/10'
      )}
    >
      <button
        type="button"
        className="h-20 min-w-0 overflow-hidden"
        aria-pressed={selected}
        onClick={onSelect}
      >
        <LoadoutThumbnail
          key={equipped?.skin.id ?? weaponKey}
          weaponKey={weaponKey}
          equipped={equipped}
        />
      </button>
      {menu.menu}
      {canChangeLobbyWeapon && !equipped?.reviewOnly && equipped?.skin.status !== 'DRAFT' && (
        <button
          type="button"
          className="absolute top-14 right-2 flex size-6 items-center justify-center rounded-none border border-white/20 bg-neutral-950/90 text-sky-200 shadow transition hover:bg-sky-400 hover:text-sky-950 disabled:cursor-not-allowed disabled:opacity-50"
          title={lobbyButtonLabel}
          aria-label={lobbyButtonLabel}
          disabled={loadoutLocked || lobbyWeaponId !== null || lobbySelected}
          onClick={() =>
            equipped ? onSetLobbyWeapon(equipped) : onSetDefaultLobbyWeapon(weaponKey)
          }
        >
          {lobbySelected ? <Check className="size-3.5" /> : <Users className="size-3.5" />}
        </button>
      )}
      <span className="flex min-w-0 items-center justify-center overflow-hidden px-1">
        <span
          className="block truncate text-center text-xs font-bold tracking-wide text-neutral-300"
          title={equipped?.skin.name ?? displayWeapon(weaponKey)}
        >
          {equipped?.skin.name ?? displayWeapon(weaponKey)}
        </span>
      </span>
    </div>
  )
}

function LoadoutThumbnail({
  weaponKey,
  equipped
}: {
  weaponKey: string
  equipped: OwnedSkin | undefined
}): JSX.Element {
  const skinId = equipped?.skin.id
  const installationPath = useGameSettingsStore((state) => state.savedPath)
  const cacheKey = equipped
    ? `skin-loadout:v3:${skinId}:${skinPreviewRevision(equipped.skin)}`
    : `default-loadout:v3:${installationPath ?? 'auto'}:${weaponKey}`

  return (
    <span className="weapon-preview-well relative flex h-20 w-full shrink-0 items-center justify-center overflow-hidden bg-slate-950/75">
      <SkinModelThumbnail
        showAppliedStickers
        key={cacheKey}
        cacheKey={cacheKey}
        skinId={skinId}
        previewHiddenTextures={equipped?.skin.previewHiddenTextures}
        previewRotation={equipped?.skin.previewRotation}
        modelPath={skinId ? undefined : defaultPlayerModelPath(weaponKey)}
        sourceRevision={
          equipped ? skinPreviewRevision(equipped.skin) : (installationPath ?? 'unloaded')
        }
        modelKey={skinId ? `loadout-${skinId}` : undefined}
        weaponKey={weaponKey}
        fallback={
          <Crosshair
            className={skinId ? 'size-5 text-sky-300/70' : 'size-5 text-neutral-600'}
            aria-hidden="true"
          />
        }
        className="pointer-events-none absolute inset-0"
      />
    </span>
  )
}

function StockWeaponCard({
  weaponKey,
  equipped,
  changing,
  onEquip,
  onPreview
}: {
  weaponKey: string
  equipped: boolean
  changing: boolean
  onEquip: () => void
  onPreview: () => void
}) {
  const t = useInventoryText()
  const name = t('stockWeapon').replace('{{weapon}}', displayWeapon(weaponKey))
  const menu = useItemContextMenu(
    t('preview'),
    onPreview,
    false,
    undefined,
    [
      {
        label: t('customize'),
        icon: Paintbrush,
        disabled: !stockStickerModel(weaponKey),
        action: () => useInventoryStore.getState().selectWeapon({ key: `stock:${weaponKey}`, name })
      }
    ],
    Eye
  )
  return (
    <article
      tabIndex={0}
      onContextMenu={menu.onContextMenu}
      onKeyDown={menu.onKeyDown}
      className="flex min-h-56 flex-col border border-white/10 bg-neutral-900/90 p-4"
    >
      {menu.menu}
      <button
        type="button"
        className="relative h-40 w-full"
        aria-label={`${t('preview')}: ${name}`}
        onClick={onPreview}
      >
        <SkinModelThumbnail
          showAppliedStickers
          cacheKey={`stock-list:${weaponKey}`}
          weaponKey={weaponKey}
          modelPath={defaultPlayerModelPath(weaponKey)}
          fallback={name}
          className="absolute inset-0"
        />
      </button>
      <h3 className="mt-1 text-sm font-semibold">{name}</h3>
      <div className="mt-auto flex justify-end gap-2 border-t border-white/10 pt-3">
        <Button variant="ghost" onClick={onPreview}>
          {t('preview')}
        </Button>
        <Button
          className="min-w-28"
          disabled={changing || equipped}
          variant={equipped ? 'ghost' : 'primary'}
          onClick={onEquip}
        >
          {changing ? (
            <LoaderCircle className="mr-1 size-3.5 animate-spin" aria-hidden="true" />
          ) : equipped ? (
            <EyeOff className="mr-1 size-3.5" aria-hidden="true" />
          ) : (
            <Eye className="mr-1 size-3.5" aria-hidden="true" />
          )}
          {t(changing ? 'pending' : equipped ? 'equipped' : 'equip')}
        </Button>
      </div>
    </article>
  )
}
