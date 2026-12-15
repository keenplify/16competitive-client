import { parseGameVersion } from '../shared/game-version'
import { parseMusicMix, validateMusicBuy, parseMusicPurchase } from '../shared/music-kits'
import { cachedStickerImage } from './game/sticker-image-cache'
import { parseStickerPurchase } from '../shared/stickers'
import { stockStickerModel } from '../shared/stock-sticker-models'
import {
  parseStickerSnapshot,
  stickerId,
  stickerUuid,
  stickerImagePath,
  validateStickerBuy
} from '../shared/stickers'
import { validateProjection } from '../renderer/src/libs/web-hlmv/lib/sticker-atlas'
import { isSkinPreviewHiddenTextures } from '../shared/skin-preview-hidden-textures'
import { isSkinPreviewAudio } from '../shared/skin-preview-audio'
import { isSkinPreviewRotation } from '../shared/skin-preview-rotation'
import {
  musicKitLogoUrls,
  parseMusicKits,
  validateMusicTeam,
  validateMusicKitId,
  validateMusicEvent
} from '../shared/music-kits'
import { STOCK_CHARACTERS } from '../shared/skins'
import {
  parseCollections,
  parseCollectionDetail,
  parseCollectionQuote,
  parseCollectionPurchase,
  validateCollectionId,
  validateCollectionCurrency,
  validateCollectionBuy
} from '../shared/skin-collections'
import { shell } from 'electron'
import { clearSessionToken, getSessionToken } from './auth'
import { matchmakingConnection } from './matchmaking'
import { resolvePreferredMatchmakingApiUrl } from './matchmaking-regions'
import type {
  LobbyLoadout,
  OwnedSkin,
  Skin,
  SkinCurrency,
  SkinGift,
  SkinGiftChoice,
  SkinResaleQuote,
  SkinResaleResult,
  UnlockResult
} from '../shared/skins'
import { readCachedSkinPreview, writeCachedSkinPreview } from './skin-preview-cache'
import {
  isSkinPreviewImageFields,
  skinPreviewRevision,
  withSkinPreviewImageUrl
} from '../shared/skins'
import {
  parsePaymentOrder,
  parseManualOrder,
  validateTransferDetails,
  parsePaymentSnapshot,
  validatePaymentAmount,
  validateLocalMinor,
  validatePaymentId
} from '../shared/payments'
import { validatePaymentProvider } from '../shared/payments'
import {
  parseWithdrawalHistory,
  parseWithdrawalOptions,
  parseWithdrawalResult,
  validateCreateWithdrawal
} from '../shared/withdrawals'

const PREVIEW_MODEL_CACHE_ENABLED = true
const SKIN_API_URL_CACHE_MS = 5_000

const skinIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const giftRewardIdPattern =
  /^(?:skin:[0-9a-f-]{36}|points:(?:2000|3000|4000|5000)|pcoins:(?:[1-9]\d{2}|1\d{3}|2000))$/i
const weaponKeyPattern = /^[a-z0-9_]+$/

type ApiError = Error & { code?: string }

let cachedSkinApiUrl: { url: string; expiresAt: number } | null = null
let pendingSkinApiUrl: Promise<string> | null = null
const previewRevisions = new Map<string, string>()

const makeError = (message: string, code?: string): ApiError =>
  Object.assign(new Error(message), { code })

const getSkinApiUrl = async (): Promise<string> => {
  const activeApiUrl = matchmakingConnection.getActiveApiUrl()
  if (activeApiUrl) {
    cachedSkinApiUrl = { url: activeApiUrl, expiresAt: Date.now() + SKIN_API_URL_CACHE_MS }
    return activeApiUrl
  }
  if (cachedSkinApiUrl && cachedSkinApiUrl.expiresAt > Date.now()) return cachedSkinApiUrl.url
  if (pendingSkinApiUrl) return pendingSkinApiUrl

  pendingSkinApiUrl = resolvePreferredMatchmakingApiUrl()
    .then((url) => {
      cachedSkinApiUrl = { url, expiresAt: Date.now() + SKIN_API_URL_CACHE_MS }
      return url
    })
    .finally(() => {
      pendingSkinApiUrl = null
    })
  return pendingSkinApiUrl
}

const skinApiUrl = async (path: string): Promise<string> => {
  const baseUrl = await getSkinApiUrl()
  return new URL(path, `${baseUrl.replace(/\/$/, '')}/`).toString()
}

const isSkin = (value: unknown): value is Skin => {
  if (typeof value !== 'object' || value === null) return false
  const skin = value as Record<string, unknown>
  return (
    (skin.previewHiddenTextures === undefined ||
      isSkinPreviewHiddenTextures(skin.previewHiddenTextures)) &&
    (skin.previewRotation === undefined || isSkinPreviewRotation(skin.previewRotation)) &&
    isSkinPreviewImageFields(skin) &&
    typeof skin.id === 'string' &&
    typeof skin.gameVersion === 'string' &&
    ['DRAFT', 'ACTIVE', 'UNLISTED', 'DISABLED'].includes(String(skin.status)) &&
    typeof skin.weaponKey === 'string' &&
    typeof skin.name === 'string' &&
    (typeof skin.description === 'string' || skin.description === null) &&
    typeof skin.pricePoints === 'number' &&
    typeof skin.pointsEnabled === 'boolean' &&
    (typeof skin.pricePCash === 'number' || skin.pricePCash === null) &&
    typeof skin.viewerPCash === 'number' &&
    (typeof skin.availableFrom === 'string' || skin.availableFrom === null) &&
    (typeof skin.availableUntil === 'string' || skin.availableUntil === null) &&
    typeof skin.creatorName === 'string' &&
    (typeof skin.creatorUrl === 'string' || skin.creatorUrl === null) &&
    typeof skin.sourceUrl === 'string' &&
    typeof skin.licenseName === 'string' &&
    (typeof skin.licenseUrl === 'string' || skin.licenseUrl === null) &&
    typeof skin.attributionText === 'string' &&
    (typeof skin.viewModelPath === 'string' || skin.viewModelPath === null) &&
    (typeof skin.playerModelPath === 'string' || skin.playerModelPath === null) &&
    (typeof skin.worldModelPath === 'string' || skin.worldModelPath === null) &&
    (typeof skin.actionSoundPath === 'string' || skin.actionSoundPath === null) &&
    (typeof skin.explosionSpritePath === 'string' || skin.explosionSpritePath === null)
  )
}

const isOwnedSkin = (value: unknown): value is OwnedSkin => {
  if (typeof value !== 'object' || value === null) return false
  const owned = value as Record<string, unknown>
  return (
    typeof owned.skin === 'object' &&
    owned.skin !== null &&
    typeof (owned.skin as Record<string, unknown>).id === 'string' &&
    typeof owned.acquiredAt === 'string' &&
    typeof owned.acquiredForPoints === 'number' &&
    (owned.reviewOnly === undefined || typeof owned.reviewOnly === 'boolean') &&
    (typeof owned.equippedAt === 'string' || owned.equippedAt === null) &&
    typeof owned.lobbySelected === 'boolean'
  )
}

const playerRequest = async (path: string, init: RequestInit = {}): Promise<unknown> => {
  const token = getSessionToken()
  if (!token) throw makeError('Sign in to manage skins.', 'UNAUTHORIZED')
  const request = (url: string): Promise<Response> =>
    fetch(url, {
      ...init,
      headers: { authorization: `Bearer ${token}`, ...init.headers },
      signal: init.signal ?? AbortSignal.timeout(10_000)
    })
  const url = await skinApiUrl(path)
  const loadoutRead = !init.method && (path.startsWith('/skins/mine?') || path === '/skins/lobby-loadout')
  let response = await request(url).catch(() => null)
  if (loadoutRead && (!response || [502, 503, 504].includes(response.status))) {
    await response?.body?.cancel()
    const origin = await resolvePreferredMatchmakingApiUrl(new URL(url).origin)
    if (getSessionToken() !== token) throw makeError('Sign in to manage skins.', 'UNAUTHORIZED')
    response = await request(new URL(path, origin).href).catch(() => null)
  }
  if (!response) throw makeError('Could not reach the shop server.')
  const body: unknown = await response.json().catch(() => null)
  if (response.status === 401) {
    clearSessionToken()
    throw makeError('Your session expired. Sign in again.', 'UNAUTHORIZED')
  }
  if (!response.ok) {
    const error = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {}
    throw makeError(
      typeof error.message === 'string' ? error.message : 'Shop request failed.',
      typeof error.error === 'string' ? error.error : undefined
    )
  }
  return body
}

const collectionRequest = async (path: string, init?: RequestInit): Promise<unknown> => {
  try {
    return await playerRequest(path, init)
  } catch (error) {
    throw new Error((error as ApiError).code ?? 'COLLECTION_FAILED')
  }
}
export const listCollections = async () =>
  parseCollections(await collectionRequest('/skin-collections'))
export const getCollection = async (id: unknown) =>
  parseCollectionDetail(await collectionRequest(`/skin-collections/${validateCollectionId(id)}`))
export const getCollectionQuote = async (id: unknown, currency: unknown) =>
  parseCollectionQuote(
    await collectionRequest(
      `/skin-collections/${validateCollectionId(id)}/quote?currency=${validateCollectionCurrency(currency)}`
    )
  )
export const buyCollection = async (id: unknown, input: unknown) =>
  parseCollectionPurchase(
    await collectionRequest(`/skin-collections/${validateCollectionId(id)}/buy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validateCollectionBuy(input))
    })
  )

export const listSkins = async (weaponKey?: unknown): Promise<Skin[]> => {
  if (
    weaponKey !== undefined &&
    (typeof weaponKey !== 'string' || !weaponKeyPattern.test(weaponKey))
  ) {
    throw new Error('Invalid weapon filter')
  }
  const data = await playerRequest('/skins/store')
  if (!Array.isArray(data) || !data.every(isSkin)) {
    throw new Error('Could not load skins currently on sale.')
  }
  for (const skin of data) previewRevisions.set(skin.id, skinPreviewRevision(skin))
  for (const skin of data)
    previewRevisions.set(`${skin.id}-view`, skin.viewModelPath ?? 'unavailable')
  const apiUrl = await getSkinApiUrl()
  const skins = data.map((skin) => withSkinPreviewImageUrl(skin, apiUrl))
  return weaponKey ? skins.filter((skin) => skin.weaponKey === weaponKey) : skins
}

const MAX_PREVIEW_IMAGE_BYTES = 4_000_000
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
let previewImageAccess: { token: string; allowed: Promise<boolean> } | null = null

export const getPreviewImageAccess = (): Promise<boolean> => {
  const token = getSessionToken()
  if (!token) return Promise.resolve(false)
  if (previewImageAccess?.token !== token) {
    const allowed = playerRequest('/admin/skins/preview-images/access').then(
      (body) => typeof body === 'object' && body !== null && (body as { allowed?: unknown }).allowed === true,
      () => false
    )
    previewImageAccess = { token, allowed }
  }
  return previewImageAccess.allowed
}

export const uploadPreviewImage = async (
  skinId: unknown,
  revision: unknown,
  png: unknown
): Promise<void> => {
  if (typeof skinId !== 'string' || !uuidPattern.test(skinId)) throw new Error('Invalid skin')
  if (
    typeof revision !== 'string' ||
    revision.length < 1 ||
    revision.length > 1_024 ||
    [...revision].some((character) => character < ' ' || character === '\u007f')
  ) {
    throw new Error('Invalid preview revision')
  }
  if (
    !(png instanceof ArrayBuffer) ||
    png.byteLength > MAX_PREVIEW_IMAGE_BYTES ||
    !PNG_SIGNATURE.every((byte, index) => new Uint8Array(png, 0, Math.min(8, png.byteLength))[index] === byte)
  ) {
    throw new Error('Invalid preview image')
  }
  if (!(await getPreviewImageAccess())) throw makeError('Only staff can publish store images.', 'FORBIDDEN')
  const form = new FormData()
  form.append('revision', revision)
  form.append('file', new Blob([png], { type: 'image/png' }), 'card.png')
  await playerRequest(`/admin/skins/${skinId}/preview-image`, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(30_000)
  })
}

export const getPayments = async () => parsePaymentSnapshot(await playerRequest('/payments/p-cash'))

export const getWithdrawalOptions = async () =>
  parseWithdrawalOptions(await playerRequest('/withdrawals/options'))

export const getWithdrawalHistory = async () =>
  parseWithdrawalHistory(await playerRequest('/withdrawals'))

export const createWithdrawal = async (input: unknown) =>
  parseWithdrawalResult(
    await playerRequest('/withdrawals', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validateCreateWithdrawal(input))
    })
  )

export const createPayment = async (requestId: unknown, amount: unknown, provider?: unknown) => {
  const selected = validatePaymentProvider(provider)
  const data = await playerRequest(
    selected === 'paymongo'
      ? '/payments/paymongo'
      : selected === 'polar'
        ? '/payments/polar'
        : '/payments/p-cash',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        requestId: validatePaymentId(requestId),
        amount: validatePaymentAmount(amount)
      }),
      signal: AbortSignal.timeout(25_000)
    }
  )
  const order = parsePaymentOrder(data)
  if (order.checkoutUrl) {
    try {
      await shell.openExternal(order.checkoutUrl)
    } catch {
      /* History retains a validated checkout link. */
    }
  }
  return order
}

export const refreshPayment = async (id: unknown, provider?: unknown) =>
  parsePaymentSnapshot(
    await playerRequest(
      `/payments/${validatePaymentProvider(provider) === 'paymongo' ? 'paymongo' : validatePaymentProvider(provider) === 'polar' ? 'polar' : 'p-cash'}/${validatePaymentId(id)}/refresh`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(25_000)
      }
    )
  )

const pendingInventories = new Map<string, Promise<OwnedSkin[]>>()

export const getOwnedSkins = async (gameVersion: unknown = 'cs16'): Promise<OwnedSkin[]> => {
  const game = parseGameVersion(gameVersion)
  const key = JSON.stringify([getSessionToken(), game])
  const pending = pendingInventories.get(key)
  if (pending) return pending
  const request = fetchOwnedSkins(game).finally(() => pendingInventories.delete(key))
  pendingInventories.set(key, request)
  return request
}

const fetchOwnedSkins = async (game: string): Promise<OwnedSkin[]> => {
  const data = await playerRequest(`/skins/mine?gameVersion=${game}`)
  if (!Array.isArray(data) || !data.every(isOwnedSkin))
    throw new Error('The server returned an invalid inventory.')
  for (const { skin } of data) {
    previewRevisions.set(skin.id, skinPreviewRevision(skin))
    previewRevisions.set(`${skin.id}-view`, skin.viewModelPath ?? 'unavailable')
  }
  return data
}

const isResaleQuote = (value: unknown): value is SkinResaleQuote => {
  if (typeof value !== 'object' || value === null) return false
  const quote = value as Record<string, unknown>
  return (
    typeof quote.skinId === 'string' &&
    (quote.currency === 'POINTS' || quote.currency === 'P_CASH') &&
    Number.isSafeInteger(quote.purchasePrice) &&
    Number(quote.purchasePrice) > 0 &&
    Number.isSafeInteger(quote.payout) &&
    Number(quote.payout) > 0
  )
}

export const getSkinResaleQuote = async (skinId: unknown): Promise<SkinResaleQuote> => {
  const id = validateSkinId(skinId)
  const data = await playerRequest(`/skins/${id}/resale-quote`).catch((error: unknown) => {
    throw new Error((error as ApiError).code ?? 'REFUND_ELIGIBILITY_UNAVAILABLE')
  })
  if (!isResaleQuote(data) || data.skinId !== id)
    throw new Error('The server returned an invalid sale price.')
  return data
}

export const sellSkin = async (skinId: unknown, quote: unknown): Promise<SkinResaleResult> => {
  const id = validateSkinId(skinId)
  if (!isResaleQuote(quote) || quote.skinId !== id) throw new Error('Invalid sale price.')
  const data = await playerRequest(`/skins/${id}/sell`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ currency: quote.currency, payout: quote.payout })
  })
  if (
    !isResaleQuote(data) ||
    data.skinId !== id ||
    !('balance' in data) ||
    !Number.isSafeInteger(data.balance)
  ) {
    throw new Error('The server returned an invalid sale result.')
  }
  return data as SkinResaleResult
}

export const getLobbyLoadout = async (): Promise<LobbyLoadout> => {
  const data = await playerRequest('/skins/lobby-loadout')
  if (
    typeof data !== 'object' ||
    data === null ||
    typeof (data as Record<string, unknown>).playerModel !== 'string' ||
    !(
      typeof (data as Record<string, unknown>).weaponSkinId === 'string' ||
      (data as Record<string, unknown>).weaponSkinId === null
    ) ||
    typeof (data as Record<string, unknown>).weaponKey !== 'string' ||
    !(
      typeof (data as Record<string, unknown>).weaponModelPath === 'string' ||
      (data as Record<string, unknown>).weaponModelPath === null
    )
  ) {
    throw new Error('The server returned an invalid lobby loadout.')
  }
  return data as LobbyLoadout
}

const validateSkinId = (skinId: unknown): string => {
  if (typeof skinId !== 'string' || !skinIdPattern.test(skinId)) throw new Error('Invalid skin ID')
  return skinId
}

export const unlockSkin = async (skinId: unknown, currency: unknown): Promise<UnlockResult> => {
  const id = validateSkinId(skinId)
  if (currency !== 'POINTS' && currency !== 'P_CASH') {
    throw makeError('Invalid purchase currency.', 'SKIN_UNAVAILABLE')
  }
  const catalog = await listSkins()
  const skin = catalog.find((item) => item.id === id)
  if (!skin) throw makeError('This skin is not currently available.', 'SKIN_UNAVAILABLE')

  if (currency === 'POINTS') {
    if (!skin.pointsEnabled) {
      throw makeError('This skin is not available for Points.', 'SKIN_UNAVAILABLE')
    }
    const data = await playerRequest(`/skins/${id}/unlock`, { method: 'POST' })
    if (
      typeof data !== 'object' ||
      data === null ||
      typeof (data as Record<string, unknown>).points !== 'number'
    ) {
      throw new Error('The server returned an invalid unlock result.')
    }
    return { ...(data as Record<string, unknown>), currency: 'POINTS' } as UnlockResult
  }

  if (skin.pricePCash !== null) {
    const data = await playerRequest(`/skins/${id}/unlock-p-cash`, { method: 'POST' })
    if (
      typeof data !== 'object' ||
      data === null ||
      typeof (data as Record<string, unknown>).pCash !== 'number'
    ) {
      throw new Error('The server returned an invalid P Cash unlock result.')
    }
    return {
      ...(data as Record<string, unknown>),
      currency: 'P_CASH' as SkinCurrency
    } as UnlockResult
  }

  throw makeError('This skin does not have an available purchase method.', 'SKIN_UNAVAILABLE')
}

export const equipSkin = async (skinId: unknown, gameVersion: unknown = 'cs16'): Promise<void> => {
  await playerRequest(
    `/skins/${validateSkinId(skinId)}/equip?gameVersion=${parseGameVersion(gameVersion)}`,
    { method: 'POST' }
  )
}

export const unequipSkin = async (
  skinId: unknown,
  gameVersion: unknown = 'cs16'
): Promise<void> => {
  await playerRequest(
    `/skins/${validateSkinId(skinId)}/unequip?gameVersion=${parseGameVersion(gameVersion)}`,
    { method: 'POST' }
  )
}

export const setLobbyWeapon = async (skinId: unknown): Promise<void> => {
  await playerRequest(`/skins/${validateSkinId(skinId)}/lobby-weapon`, { method: 'POST' })
}

export const setLobbyWeaponKey = async (weaponKey: unknown): Promise<void> => {
  if (typeof weaponKey !== 'string' || !weaponKeyPattern.test(weaponKey)) {
    throw new Error('Invalid lobby weapon')
  }
  await playerRequest('/skins/lobby-weapon', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ weaponKey })
  })
}

export const setLobbyPlayerModel = async (modelPath: unknown): Promise<void> => {
  if (
    typeof modelPath !== 'string' ||
    !/^(?:player\/[a-z0-9_]+\/[a-z0-9_]+\.mdl|skin:[0-9a-f-]{36})$/i.test(modelPath)
  ) {
    throw new Error('Invalid lobby player model')
  }
  await playerRequest('/skins/lobby-player-model', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ modelPath })
  })
}

export const getSkinPreviewModel = async (
  skinId: unknown,
  kind: unknown = 'player'
): Promise<ArrayBuffer> => {
  if (kind !== 'player' && kind !== 'view') throw makeError('Invalid preview model type.')
  const token = getSessionToken()
  if (!token) throw makeError('Sign in to preview skins.', 'UNAUTHORIZED')
  const validatedSkinId = validateSkinId(skinId)
  const cacheId = kind === 'view' ? `${validatedSkinId}-view` : validatedSkinId
  const revision = previewRevisions.get(cacheId)
  if (PREVIEW_MODEL_CACHE_ENABLED) {
    const cached = await readCachedSkinPreview(cacheId, revision)
    if (cached) return cached
  }

  const response = await fetch(
    await skinApiUrl(`/skins/${validatedSkinId}/preview-model?kind=${kind}`),
    {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000)
    }
  ).catch(() => {
    throw makeError('Could not reach the preview server.')
  })
  if (response.status === 401) {
    clearSessionToken()
    throw makeError('Your session expired. Sign in again.', 'UNAUTHORIZED')
  }
  if (!response.ok) {
    throw makeError(
      response.status === 404
        ? 'This model preview is not available yet.'
        : 'Could not load this model preview.'
    )
  }
  if (!response.headers.get('content-type')?.startsWith('application/octet-stream')) {
    throw makeError('The preview server returned an invalid model.')
  }
  const contentLength = Number(response.headers.get('content-length'))
  if (Number.isFinite(contentLength) && (contentLength < 1 || contentLength > 32 * 1024 * 1024)) {
    throw makeError('The preview model is an unsupported size.')
  }
  const model = await response.arrayBuffer()
  if (model.byteLength === 0 || model.byteLength > 32 * 1024 * 1024) {
    throw makeError('The preview model is an unsupported size.')
  }
  if (PREVIEW_MODEL_CACHE_ENABLED) {
    await writeCachedSkinPreview(cacheId, model, revision).catch((error: unknown) => {
      console.warn('Could not cache skin preview model', { skinId: validatedSkinId, error })
    })
  }
  return model
}

export const getSkinPreviewExplosionSprite = async (
  skinId: unknown
): Promise<ArrayBuffer | null> => {
  const token = getSessionToken()
  if (!token) throw makeError('Sign in to preview skins.', 'UNAUTHORIZED')
  const id =
    typeof skinId === 'string' && /^stock:[a-z0-9]{1,16}$/.test(skinId)
      ? skinId
      : validateSkinId(skinId)
  const response = await fetch(await skinApiUrl(`/skins/${id}/preview-explosion-sprite`), {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000)
  })
  if (response.status === 404) return null
  if (response.status === 401) {
    clearSessionToken()
    throw makeError('Your session expired. Sign in again.', 'UNAUTHORIZED')
  }
  if (
    !response.ok ||
    !response.headers.get('content-type')?.startsWith('application/octet-stream')
  ) {
    throw makeError('Could not load the explosion preview.')
  }
  const size = Number(response.headers.get('content-length'))
  if (Number.isFinite(size) && (size < 1 || size > 5 * 1024 * 1024)) {
    throw makeError('The explosion preview is an unsupported size.')
  }
  const sprite = await response.arrayBuffer()
  const magic = new Uint8Array(sprite, 0, Math.min(4, sprite.byteLength))
  if (
    sprite.byteLength < 42 ||
    sprite.byteLength > 5 * 1024 * 1024 ||
    String.fromCharCode(...magic) !== 'IDSP'
  ) {
    throw makeError('The preview server returned an invalid sprite.')
  }
  return sprite
}

export const getSkinPreviewActionSound = async (skinId: unknown): Promise<ArrayBuffer | null> => {
  const token = getSessionToken()
  if (!token) throw makeError('Sign in to preview skins.', 'UNAUTHORIZED')
  const id =
    typeof skinId === 'string' && /^stock:[a-z0-9]{1,16}$/.test(skinId)
      ? skinId
      : validateSkinId(skinId)
  const response = await fetch(await skinApiUrl(`/skins/${id}/preview-action-sound`), {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000)
  })
  if (response.status === 404) return null
  if (response.status === 401) {
    clearSessionToken()
    throw makeError('Your session expired. Sign in again.', 'UNAUTHORIZED')
  }
  if (
    !response.ok ||
    !response.headers.get('content-type')?.startsWith('application/octet-stream')
  ) {
    throw makeError('Could not load the sound preview.')
  }
  const size = Number(response.headers.get('content-length'))
  if (Number.isFinite(size) && (size < 1 || size > 5 * 1024 * 1024)) {
    throw makeError('The sound preview is an unsupported size.')
  }
  const sound = await response.arrayBuffer()
  if (!isSkinPreviewAudio(sound)) {
    throw makeError('The preview server returned an invalid WAV.')
  }
  return sound
}

// Keeps the launcher log readable: the gift overlay polls once a minute while the
// player waits in the lobby, so only state changes are reported.
let lastReportedPendingGift: string | null | undefined

export const getPendingSkinGift = async (): Promise<SkinGift | null> => {
  const data = await playerRequest('/skin-gifts/pending').catch((error: unknown) => {
    console.warn('[SkinGift] pending gift request failed', {
      message: error instanceof Error ? error.message : String(error)
    })
    throw error
  })
  if (typeof data !== 'object' || data === null)
    throw new Error('The server returned an invalid gift response.')
  const gift = (data as Record<string, unknown>).gift
  if (gift === null) {
    if (lastReportedPendingGift !== null) {
      lastReportedPendingGift = null
      console.info('[SkinGift] no pending gift for this account')
    }
    return null
  }
  if (
    typeof gift !== 'object' ||
    gift === null ||
    typeof (gift as Record<string, unknown>).id !== 'string' ||
    typeof (gift as Record<string, unknown>).title !== 'string' ||
    !Array.isArray((gift as Record<string, unknown>).choices)
  ) {
    throw new Error('The server returned an invalid gift.')
  }
  const pendingGift = gift as SkinGift
  if (lastReportedPendingGift !== pendingGift.id) {
    lastReportedPendingGift = pendingGift.id
    console.info('[SkinGift] pending gift available', {
      giftId: pendingGift.id,
      kind: pendingGift.kind
    })
  }
  return pendingGift
}

export const claimSkinGift = async (
  giftId: unknown,
  rewardId: unknown
): Promise<{
  reward: SkinGiftChoice
  pointsGranted?: number
  pCoinsGranted?: number
}> => {
  const id = validateSkinId(giftId)
  if (typeof rewardId !== 'string' || !giftRewardIdPattern.test(rewardId)) {
    throw new Error('Invalid gift reward ID')
  }
  const data = await playerRequest(`/skin-gifts/${id}/claim`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ rewardId })
  })
  if (
    typeof data !== 'object' ||
    data === null ||
    typeof (data as Record<string, unknown>).reward !== 'object' ||
    (data as Record<string, unknown>).reward === null
  ) {
    throw new Error('The server returned an invalid gift claim.')
  }
  return data as {
    reward: SkinGiftChoice
    pointsGranted?: number
    pCoinsGranted?: number
  }
}

export const createManualPayment = async (
  requestId: unknown,
  methodId: unknown,
  amount: unknown,
  localMinor?: unknown
) =>
  parseManualOrder(
    await playerRequest('/payments/manual', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        requestId: validatePaymentId(requestId),
        methodId: validatePaymentId(methodId),
        amount: validatePaymentAmount(amount),
        ...(localMinor == null ? {} : { localMinor: validateLocalMinor(localMinor) })
      })
    })
  )
export const submitManualPayment = async (id: unknown, senderName: unknown, reference: unknown) =>
  parseManualOrder(
    await playerRequest(`/payments/manual/${validatePaymentId(id)}/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validateTransferDetails(senderName, reference))
    }).catch((error: unknown) => {
      // Only the message crosses IPC, and the renderer explains this refusal by its code.
      if ((error as ApiError)?.code === 'PAYMENT_REFERENCE_USED')
        throw new Error('PAYMENT_REFERENCE_USED')
      throw error
    })
  )
export const cancelManualPayment = async (id: unknown) =>
  parseManualOrder(
    await playerRequest(`/payments/manual/${validatePaymentId(id)}/cancel`, { method: 'POST' })
  )

export const setCharacter = async (team: unknown, model: unknown, gameVersion?: unknown): Promise<void> => {
  if (
    (team !== 'ct' && team !== 't') ||
    typeof model !== 'string' ||
    !(STOCK_CHARACTERS[team] as readonly string[]).includes(model)
  )
    throw new Error('Invalid character selection')
  await playerRequest(`/skins/character?gameVersion=${parseGameVersion(gameVersion)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ team, model })
  })
}

const musicRequest = async (path: string, init?: RequestInit): Promise<unknown> => {
  try {
    return await playerRequest(path, init)
  } catch (error) {
    const code = (error as ApiError).code
    if (
      code &&
      /^(?:MUSIC_[A-Z_]+|INSUFFICIENT_POINTS|INSUFFICIENT_P_CASH|UNAUTHORIZED)$/.test(code)
    )
      throw new Error(code)
    throw error
  }
}
export const listMusicKits = async () =>
  musicKitLogoUrls(parseMusicKits(await musicRequest('/music-kits?cues=v2')), await getSkinApiUrl())
export const saveMusicMix = async (mix: unknown) =>
  musicKitLogoUrls(
    parseMusicKits(
      await musicRequest('/music-kits/mix', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(parseMusicMix(mix))
      })
    ),
    await getSkinApiUrl()
  )
export const buyMusicKit = async (
  id: unknown,
  expectedPrice: unknown,
  currency: unknown = 'POINTS'
): Promise<{ points: number; pCash?: number }> => {
  const input = validateMusicBuy(expectedPrice, currency)
  return parseMusicPurchase(
    await musicRequest(`/music-kits/${validateMusicKitId(id)}/buy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input)
    })
  )
}
export const equipMusicKit = async (id: unknown, team: unknown): Promise<void> => {
  await musicRequest('/music-kits/equip', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      id: id === null ? null : validateMusicKitId(id),
      team: validateMusicTeam(team)
    })
  })
}
export const previewMusicKit = async (id: unknown, event: unknown): Promise<ArrayBuffer> => {
  const token = getSessionToken()
  if (!token) throw new Error('UNAUTHORIZED')
  const url = await skinApiUrl(
    `/music-kits/${validateMusicKitId(id)}/preview?event=${validateMusicEvent(event)}`
  )
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000)
  })
  if (!response.ok || Number(response.headers.get('content-length')) > 24 * 1024 * 1024)
    throw new Error('MUSIC_PREVIEW_FAILED')
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength > 24 * 1024 * 1024) throw new Error('MUSIC_PREVIEW_FAILED')
  return bytes
}

export const listStickers = async () => parseStickerSnapshot(await collectionRequest('/stickers'))
export const buySticker = async (id: unknown, input: unknown): Promise<{ id: string }> => {
  return parseStickerPurchase(
    await collectionRequest(`/stickers/${stickerId(id)}/buy`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(validateStickerBuy(input))
    })
  )
}
export const removeSticker = async (id: unknown): Promise<void> => {
  await collectionRequest(`/stickers/items/${stickerUuid(id)}/remove`, { method: 'POST' })
}
export const applySticker = async (
  id: unknown,
  weaponKey: unknown,
  projection: unknown,
  gameVersion: unknown = 'cs16',
  sourceSha256?: unknown
): Promise<void> => {
  if (
    typeof weaponKey !== 'string' ||
    !(weaponKey.startsWith('stock:')
      ? stockStickerModel(weaponKey.slice(6))
      : /^skin:[a-f0-9-]{36}$/.test(weaponKey))
  )
    throw new Error('STICKER_WEAPON_INVALID')
  if (
    sourceSha256 !== undefined &&
    (typeof sourceSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sourceSha256))
  )
    throw new Error('STICKER_MODEL_UNSUPPORTED')
  await collectionRequest(`/stickers/items/${stickerUuid(id)}/apply`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      weaponKey,
      gameVersion: parseGameVersion(gameVersion),
      projection: validateProjection(projection),
      sourceSha256
    })
  })
}
export const getStickerImage = async (path: unknown): Promise<ArrayBuffer> => {
  const key = stickerImagePath(path)
  const bytes = await cachedStickerImage(key, await skinApiUrl('/'))
  return Uint8Array.from(bytes).buffer
}
