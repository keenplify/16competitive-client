import type { GameVersion } from './game-version'
import { skinHiddenTexturesRevision } from './skin-preview-hidden-textures.ts'
import { skinPreviewRotation, type SkinPreviewRotation } from './skin-preview-rotation.ts'
import type { PaymentOrder, PaymentSnapshot } from './payments'

export const SKIN_CHANNELS = {
  collections: 'skins:collections',
  collection: 'skins:collection',
  collectionQuote: 'skins:collection-quote',
  collectionBuy: 'skins:collection-buy',
  musicKits: 'skins:music-kits',
  musicBuy: 'skins:music-buy',
  musicEquip: 'skins:music-equip',
  musicMix: 'skins:music-mix',
  musicPreview: 'skins:music-preview',
  payments: 'skins:payments',
  withdrawalOptions: 'skins:withdrawal-options',
  withdrawalHistory: 'skins:withdrawal-history',
  createWithdrawal: 'skins:create-withdrawal',
  createPayment: 'skins:create-payment',
  createManualPayment: 'skins:create-manual-payment',
  submitManualPayment: 'skins:submit-manual-payment',
  cancelManualPayment: 'skins:cancel-manual-payment',
  refreshPayment: 'skins:refresh-payment',
  list: 'skins:list',
  mine: 'skins:mine',
  resaleQuote: 'skins:resale-quote',
  sell: 'skins:sell',
  getLobbyLoadout: 'skins:get-lobby-loadout',
  setCharacter: 'skins:set-character',
  unlock: 'skins:unlock',
  equip: 'skins:equip',
  unequip: 'skins:unequip',
  previewModel: 'skins:preview-model',
  previewExplosionSprite: 'skins:preview-explosion-sprite',
  previewActionSound: 'skins:preview-action-sound',
  setLobbyWeapon: 'skins:set-lobby-weapon',
  setLobbyWeaponKey: 'skins:set-lobby-weapon-key',
  setLobbyPlayerModel: 'skins:set-lobby-player-model',
  pendingGift: 'skins:pending-gift',
  claimGift: 'skins:claim-gift',
  previewImageAccess: 'skins:preview-image-access',
  uploadPreviewImage: 'skins:upload-preview-image'
} as const

export interface Skin {
  id: string
  gameVersion: string
  status: 'DRAFT' | 'ACTIVE' | 'UNLISTED' | 'DISABLED'
  weaponKey: string
  name: string
  description: string | null
  pricePoints: number
  pointsEnabled: boolean
  pricePCash: number | null
  viewerPCash: number
  availableFrom: string | null
  availableUntil: string | null
  creatorName: string
  creatorUrl: string | null
  sourceUrl: string
  licenseName: string
  licenseUrl: string | null
  attributionText: string
  viewModelPath: string | null
  playerModelPath: string | null
  previewHiddenTextures?: string[]
  previewRotation?: SkinPreviewRotation
  /** Server-rendered store card image and the preview revision it shows. */
  previewImagePath?: string | null
  previewImageRevision?: string | null
  /** Set by the client when the server image still matches the skin. */
  previewImageUrl?: string
  worldModelPath: string | null
  actionSoundPath: string | null
  explosionSpritePath: string | null
}

export interface OwnedSkin {
  skin: Skin
  reviewOnly?: boolean
  acquiredAt: string
  acquiredForPoints: number
  equippedAt: string | null
  lobbySelected: boolean
}

/** The backend preview endpoint serves the immutable player model path. */
export const skinPreviewRevision = (
  skin: Pick<Skin, 'playerModelPath' | 'previewRotation' | 'previewHiddenTextures'>
): string =>
  `${skin.playerModelPath ?? 'unavailable'}:rotation:${skinPreviewRotation(skin.previewRotation).join(',')}:hidden:${skinHiddenTexturesRevision(skin.previewHiddenTextures)}`

const SKIN_PREVIEW_IMAGE_PATH = /^media\/16competitive\/skin-previews\/[a-f0-9]{64}\/card\.png$/

export const isSkinPreviewImageFields = (skin: Record<string, unknown>): boolean =>
  (skin.previewImagePath === undefined ||
    skin.previewImagePath === null ||
    (typeof skin.previewImagePath === 'string' &&
      SKIN_PREVIEW_IMAGE_PATH.test(skin.previewImagePath))) &&
  (skin.previewImageRevision === undefined ||
    skin.previewImageRevision === null ||
    typeof skin.previewImageRevision === 'string')

/** Store cards use the server image only for character models whose preview has not changed since. */
export const withSkinPreviewImageUrl = (skin: Skin, apiUrl: string): Skin => {
  const rest: Skin = { ...skin }
  delete rest.previewImageUrl
  const current =
    (skin.weaponKey === 'player_ct' || skin.weaponKey === 'player_t') &&
    typeof skin.previewImagePath === 'string' &&
    SKIN_PREVIEW_IMAGE_PATH.test(skin.previewImagePath) &&
    skin.previewImageRevision === skinPreviewRevision(skin)
  return current
    ? { ...rest, previewImageUrl: new URL(`/fastdl/${skin.previewImagePath}`, apiUrl).toString() }
    : rest
}

export interface SkinResaleQuote {
  skinId: string
  currency: SkinCurrency
  purchasePrice: number
  payout: number
}

export interface SkinResaleResult extends SkinResaleQuote {
  balance: number
}

export interface UnlockResult {
  skin: Skin
  points?: number
  pCash?: number
  currency: 'POINTS' | 'P_CASH'
}

export type SkinCurrency = 'POINTS' | 'P_CASH'

export const STOCK_CHARACTERS = {
  ct: ['urban', 'gsg9', 'sas', 'gign'],
  t: ['terror', 'leet', 'arctic', 'guerilla']
} as const
export type CharacterTeam = keyof typeof STOCK_CHARACTERS

export interface LobbyLoadout {
  ctCharacter?: string
  tCharacter?: string
  playerModel: string
  weaponSkinId: string | null
  weaponKey: string
  weaponModelPath: string | null
}

export interface SkinGiftSkinChoice {
  previewHiddenTextures?: string[]
  previewRotation?: SkinPreviewRotation
  id: string
  type: 'SKIN'
  skinId: string
  weaponKey: string
  name: string
  description: string | null
  owned: boolean
}

export interface SkinGiftPointsChoice {
  id: string
  type: 'POINTS'
  points: number
  name: string
  description: null
  owned: false
}

export interface SkinGiftPCoinsChoice {
  id: string
  type: 'P_COINS'
  pCoins: number
  name: string
  description: null
  owned: false
}

export type SkinGiftChoice = SkinGiftSkinChoice | SkinGiftPointsChoice | SkinGiftPCoinsChoice

export interface SkinGift {
  id: string
  kind: 'WELCOME' | 'ADMIN'
  title: string
  choices: SkinGiftChoice[]
  createdAt: string
}

export interface SkinsApi {
  stickers(): Promise<import('./stickers').StickerSnapshot>
  stickerBuy(id: string, input: import('./stickers').StickerBuy): Promise<{ id: string }>
  stickerRemove(id: string): Promise<void>
  stickerApply(
    id: string,
    weaponKey: string,
    projection: import('./stickers').StickerProjection,
    gameVersion?: GameVersion,
    sourceSha256?: string
  ): Promise<void>
  stickerImage(path: string): Promise<ArrayBuffer>
  collections(): Promise<import('./skin-collections').SkinCollection[]>
  collection(id: string): Promise<import('./skin-collections').CollectionDetail>
  collectionQuote(
    id: string,
    currency: SkinCurrency
  ): Promise<import('./skin-collections').CollectionQuote>
  collectionBuy(
    id: string,
    input: import('./skin-collections').CollectionBuyInput
  ): Promise<import('./skin-collections').CollectionPurchase>
  musicKits(): Promise<import('./music-kits').MusicKitSnapshot>
  musicBuy(
    id: string,
    expectedPrice: number,
    currency?: 'POINTS' | 'P_CASH'
  ): Promise<{ points: number; pCash?: number }>
  musicEquip(id: string | null, team: import('./music-kits').MusicTeam): Promise<void>
  musicMix(mix: import('./music-kits').MusicMix): Promise<import('./music-kits').MusicKitSnapshot>
  musicPreview(id: string, event: import('./music-kits').MusicEvent): Promise<ArrayBuffer>
  payments(): Promise<PaymentSnapshot>
  withdrawalOptions(): Promise<import('./withdrawals').WithdrawalOptions>
  withdrawalHistory(): Promise<import('./withdrawals').WithdrawalRequest[]>
  createWithdrawal(
    input: import('./withdrawals').CreateWithdrawalInput
  ): Promise<import('./withdrawals').WithdrawalResult>
  createManualPayment(
    requestId: string,
    methodId: string,
    amount: number,
    localMinor?: number
  ): Promise<import('./payments').ManualOrder>
  submitManualPayment(
    id: string,
    senderName: string,
    reference: string
  ): Promise<import('./payments').ManualOrder>
  cancelManualPayment(id: string): Promise<import('./payments').ManualOrder>
  createPayment(
    requestId: string,
    amount: number,
    provider?: 'paymento' | 'paymongo' | 'polar'
  ): Promise<PaymentOrder>
  refreshPayment(id: string, provider?: 'paymento' | 'paymongo' | 'polar'): Promise<PaymentSnapshot>
  list(weaponKey?: string): Promise<Skin[]>
  /** Whether this account may publish store card images (staff on the asset origin). */
  previewImageAccess(): Promise<boolean>
  uploadPreviewImage(skinId: string, revision: string, png: ArrayBuffer): Promise<void>
  mine(gameVersion?: GameVersion): Promise<OwnedSkin[]>
  resaleQuote(skinId: string): Promise<SkinResaleQuote>
  sell(skinId: string, quote: SkinResaleQuote): Promise<SkinResaleResult>
  setCharacter(team: CharacterTeam, model: string, gameVersion?: GameVersion): Promise<void>
  getLobbyLoadout(): Promise<LobbyLoadout>
  unlock(skinId: string, currency: SkinCurrency): Promise<UnlockResult>
  equip(skinId: string, gameVersion?: GameVersion): Promise<void>
  unequip(skinId: string, gameVersion?: GameVersion): Promise<void>
  previewModel(skinId: string, kind?: 'player' | 'view'): Promise<ArrayBuffer>
  previewExplosionSprite(skinId: string): Promise<ArrayBuffer | null>
  previewActionSound(skinId: string): Promise<ArrayBuffer | null>
  setLobbyWeapon(skinId: string): Promise<void>
  setLobbyWeaponKey(weaponKey: string): Promise<void>
  setLobbyPlayerModel(modelPath: string): Promise<void>
  pendingGift(): Promise<SkinGift | null>
  claimGift(
    giftId: string,
    rewardId: string
  ): Promise<{
    reward: SkinGiftChoice
    pointsGranted?: number
    pCoinsGranted?: number
  }>
}
