import {
  parseCommunityBranding,
  type PartnerServer,
  type PartnerSocialLinks
} from './partner-community'
import { parseCommunityCurrency, type CommunityCurrency } from './community-currency'
export const PARTNER_BRANDING_CHANNEL = 'partner-branding:get'
export const JOINED_BRANDING_CHANNEL = 'partner-branding:joined'

export interface PartnerAppIcon {
  pngUrl: string
  icoUrl: string
  smallUrl: string
  pngSha256: string
  icoSha256: string
  smallSha256: string
}
export interface PartnerBranding {
  hideLanguageChat?: boolean
  hideGlobalChat?: boolean
  useCommunityPrefix?: boolean
  communityBrandOnly?: boolean
  hideCommunityChat?: boolean
  partnerId: string
  customScoreboardEnabled?: boolean
  priorityPaymentMethod?: string | null
  disableEmailCollection?: boolean
  offerCs13Installer?: boolean
  hideNativeHelperSetup?: boolean
  /** Hide the Steam and pNextClient downloads; the community ships its own installer. */
  hideGameDownloads?: boolean
  /** Web players must have the helper running to queue or use custom rooms. */
  requireWebHelper?: boolean
  /** Queued players may fill their match with bots. Absent or null means enabled. */
  playWithBotsEnabled?: boolean
  /** Play with Bots sits left of the Custom Game tab instead of beside the search status. */
  playWithBotsBesideCustom?: boolean
  /** Legacy 1.3 custom rooms this community hosts without a bet play only race to 5. */
  noBetCs13RaceToFive?: boolean
  /** New custom rooms open with a knife round unless the host turns it off. */
  customKnifeRound?: boolean
  /** Clear the read-only attribute of config.cfg before a game starts. */
  unlockGameConfig?: boolean
  desktopAppEnabled?: boolean
  appName?: string | null
  appIcon?: PartnerAppIcon | null
  launcherTheme?: 'latest' | 'vgui2'
  primaryColor: string
  secondaryColor: string
  tertiaryColor: string
  musicMufflePercent?: number
  musicVolumePercent?: number
  musicAudioRevision?: number
  musicUrl?: string | null
  backgroundUrl: string | null
  backgroundKind: 'image' | 'video' | null
  loginBackgroundUrl: string | null
  loginBackgroundKind: 'image' | 'video' | null
  logoUrl: string | null
  showPapamoGamesLogo: boolean
  communityName: string | null
  allowOtherCommunities: boolean
  customSocialLinksEnabled: boolean
  socialLinks: PartnerSocialLinks
  servers: PartnerServer[]
}

export interface PartnerBrandingResponse {
  branding: PartnerBranding | null
  /** Member-only community currency peg; absent from public branding. */
  currency?: CommunityCurrency | null
  /** Member-only VIP membership; null when the community has no VIP grant. */
  vip?: PartnerVipView | null
  /** Member-only shop policy; null unless the community sells for P Cash only. */
  shop?: CommunityShop | null
}

export interface CommunityShop {
  pcashOnly: boolean
  pointsPerPcash: number
  /** Members do not see Points anywhere in the launcher. */
  pointsDisabled: boolean
  /** Points prices are multiplied by this for members; 1 is regular pricing. */
  pointsMultiplier: number
}

export function parseCommunityShop(value: unknown): CommunityShop | null {
  if (value == null) return null
  const shop = value as Record<string, unknown>
  if (
    typeof value !== 'object' ||
    typeof shop.pcashOnly !== 'boolean' ||
    (shop.pointsDisabled !== undefined && typeof shop.pointsDisabled !== 'boolean') ||
    (shop.pointsMultiplier !== undefined &&
      (typeof shop.pointsMultiplier !== 'number' ||
        !Number.isSafeInteger(shop.pointsMultiplier) ||
        shop.pointsMultiplier < 1 ||
        shop.pointsMultiplier > 100)) ||
    typeof shop.pointsPerPcash !== 'number' ||
    !Number.isSafeInteger(shop.pointsPerPcash) ||
    shop.pointsPerPcash < 1 ||
    shop.pointsPerPcash > 1_000_000
  )
    throw new Error('Invalid community shop policy.')
  return {
    pcashOnly: shop.pcashOnly,
    pointsPerPcash: shop.pointsPerPcash,
    pointsDisabled: shop.pointsDisabled === true,
    pointsMultiplier: shop.pointsMultiplier ?? 1
  }
}

export interface PartnerVipView {
  active: boolean
  expiresAt: string | null
  /** The partner gates custom game creation behind active VIP. */
  customGamesVipOnly: boolean
}

export const parsePartnerVipView = (value: unknown): PartnerVipView | null => {
  if (value === null) return null
  if (
    !value || typeof value !== 'object' ||
    typeof (value as Record<string, unknown>).active !== 'boolean' ||
    !(typeof (value as Record<string, unknown>).customGamesVipOnly === 'boolean') ||
    ((value as Record<string, unknown>).expiresAt !== null &&
      (typeof (value as Record<string, unknown>).expiresAt !== 'string' ||
        !Number.isFinite(Date.parse((value as Record<string, unknown>).expiresAt as string))))
  )
    throw new Error('Invalid partner VIP payload.')
  return value as PartnerVipView
}

export interface PartnerBrandingApi {
  setCs13InstallerOffer?(enabled: boolean): Promise<void>
  get(): Promise<PartnerBrandingResponse>
  getJoined(): Promise<PartnerBrandingResponse>
}

const colorPattern = /^#[0-9a-fA-F]{6}$/
const partnerIdPattern = /^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/

export const parsePartnerBranding = (
  input: unknown,
  apiOrigin: string
): PartnerBrandingResponse => {
  if (!input || typeof input !== 'object' || !('branding' in input)) {
    throw new Error('Invalid partner branding response.')
  }
  const currency = 'currency' in input ? parseCommunityCurrency(input.currency) : null
  const vip = 'vip' in input ? parsePartnerVipView(input.vip) : null
  const shop = 'shop' in input ? parseCommunityShop(input.shop) : null
  const branding = input.branding
  if (branding === null) return { branding: null, currency, vip, shop }
  if (!branding || typeof branding !== 'object') {
    throw new Error('Invalid partner branding response.')
  }
  const value = branding as Record<string, unknown>
  if (
    typeof value.partnerId !== 'string' ||
    !partnerIdPattern.test(value.partnerId) ||
    typeof value.primaryColor !== 'string' ||
    !colorPattern.test(value.primaryColor) ||
    typeof value.secondaryColor !== 'string' ||
    !colorPattern.test(value.secondaryColor) ||
    typeof value.tertiaryColor !== 'string' ||
    !colorPattern.test(value.tertiaryColor)
  ) {
    throw new Error('Invalid partner branding palette.')
  }
  if (
    value.launcherTheme !== undefined &&
    value.launcherTheme !== 'latest' &&
    value.launcherTheme !== 'vgui2'
  ) {
    throw new Error('Invalid community launcher theme.')
  }
  const backgroundKind = value.backgroundKind
  const backgroundUrl = value.backgroundUrl
  if (
    (backgroundKind !== null && backgroundKind !== 'image' && backgroundKind !== 'video') ||
    (backgroundUrl !== null && typeof backgroundUrl !== 'string') ||
    (backgroundKind === null) !== (backgroundUrl === null)
  ) {
    throw new Error('Invalid partner background.')
  }
  for (const key of ['musicMufflePercent', 'musicVolumePercent'] as const) {
    const amount = value[key]
    if (
      amount !== undefined &&
      (!Number.isSafeInteger(amount) || Number(amount) < 0 || Number(amount) > 100)
    )
      throw new Error('Invalid community audio settings.')
  }
  if (
    value.musicAudioRevision !== undefined &&
    (!Number.isSafeInteger(value.musicAudioRevision) || Number(value.musicAudioRevision) < 1)
  )
    throw new Error('Invalid community audio revision.')
  const musicUrl = value.musicUrl ?? null
  if (musicUrl !== null && typeof musicUrl !== 'string') throw new Error('Invalid community music.')
  const logoUrl = value.logoUrl ?? null
  const loginBackgroundKind = value.loginBackgroundKind ?? null
  const loginBackgroundUrl = value.loginBackgroundUrl ?? null
  if (
    (loginBackgroundKind !== null &&
      loginBackgroundKind !== 'image' &&
      loginBackgroundKind !== 'video') ||
    (loginBackgroundUrl !== null && typeof loginBackgroundUrl !== 'string') ||
    (loginBackgroundKind === null) !== (loginBackgroundUrl === null)
  )
    throw new Error('Invalid partner login background.')
  if (logoUrl !== null && typeof logoUrl !== 'string') throw new Error('Invalid partner logo.')
  if (value.showPapamoGamesLogo !== undefined && typeof value.showPapamoGamesLogo !== 'boolean')
    throw new Error('Invalid Papamo Games logo visibility.')
  for (const [mediaUrl, endpoint] of [
    [backgroundUrl, 'asset'],
    [loginBackgroundUrl, 'login-asset'],
    [logoUrl, 'logo'],
    [musicUrl, 'music']
  ] as const) {
    if (typeof mediaUrl !== 'string') continue
    let url: URL
    try {
      url = new URL(mediaUrl)
    } catch {
      throw new Error('Invalid partner background URL.')
    }
    const api = new URL(apiOrigin)
    const localDevelopment =
      api.protocol === 'http:' && (api.hostname === 'localhost' || api.hostname === '127.0.0.1')
    if (
      url.origin !== api.origin ||
      (url.protocol !== 'https:' && !localDevelopment) ||
      url.pathname !== `/partners/branding/${value.partnerId}/${endpoint}` ||
      url.username ||
      url.password ||
      url.hash ||
      !url.searchParams.get('v') ||
      [...url.searchParams.keys()].some((key) => key !== 'v')
    ) {
      throw new Error('Unapproved partner background URL.')
    }
  }
  if (
    value.customScoreboardEnabled !== undefined &&
    typeof value.customScoreboardEnabled !== 'boolean'
  )
    throw new Error('Invalid scoreboard setting.')
  if (value.disableEmailCollection !== undefined && typeof value.disableEmailCollection !== "boolean")
    throw new Error("Invalid partner email collection setting.")
  if (value.hideNativeHelperSetup !== undefined && typeof value.hideNativeHelperSetup !== 'boolean')
    throw new Error('Invalid native helper setup visibility.')
  if (value.hideGameDownloads !== undefined && typeof value.hideGameDownloads !== 'boolean')
    throw new Error('Invalid game download visibility.')
  if (value.requireWebHelper !== undefined && typeof value.requireWebHelper !== 'boolean')
    throw new Error('Invalid Web Helper requirement.')
  if (
    value.playWithBotsEnabled !== undefined &&
    value.playWithBotsEnabled !== null &&
    typeof value.playWithBotsEnabled !== 'boolean'
  )
    throw new Error('Invalid Play with Bots setting.')
  if (
    value.playWithBotsBesideCustom !== undefined &&
    typeof value.playWithBotsBesideCustom !== 'boolean'
  )
    throw new Error('Invalid Play with Bots placement setting.')
  if (value.noBetCs13RaceToFive !== undefined && typeof value.noBetCs13RaceToFive !== 'boolean')
    throw new Error('Invalid no-bet race to 5 setting.')
  if (value.customKnifeRound !== undefined && typeof value.customKnifeRound !== 'boolean')
    throw new Error('Invalid knife round setting.')
  if (value.unlockGameConfig !== undefined && typeof value.unlockGameConfig !== 'boolean')
    throw new Error('Invalid game config setting.')
  if (value.desktopAppEnabled !== undefined && typeof value.desktopAppEnabled !== 'boolean')
    throw new Error('Invalid desktop download setting.')
  if (value.hideCommunityChat !== undefined && typeof value.hideCommunityChat !== 'boolean')
    throw new Error('Invalid community chat visibility.')
  for (const key of ["hideLanguageChat","hideGlobalChat","useCommunityPrefix","communityBrandOnly"] as const) {
    if (value[key] !== undefined && typeof value[key] !== 'boolean') throw new Error('Invalid community presentation setting.')
  }
  const appName = value.appName
  if (
    appName != null &&
    (typeof appName !== 'string' ||
      !appName.length ||
      appName.length > 64 ||
      appName !== appName.trim() ||
      /[\p{Cc}\p{Cf}<>:"/\\|?*]/u.test(appName) ||
      /[. ]$/.test(appName) ||
      /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(appName))
  )
    throw new Error('Invalid installed app name.')
  let appIcon: PartnerAppIcon | null = null
  if (value.appIcon != null) {
    if (typeof value.appIcon !== 'object') throw new Error('Invalid installed app icon.')
    const candidate = value.appIcon as Record<string, unknown>
    for (const [urlKey, hashKey, endpoint] of [
      ['pngUrl', 'pngSha256', 'app-icon'],
      ['icoUrl', 'icoSha256', 'app-icon.ico'],
      ['smallUrl', 'smallSha256', 'app-icon-192']
    ] as const) {
      const hash = candidate[hashKey],
        rawUrl = candidate[urlKey]
      if (typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash) || typeof rawUrl !== 'string')
        throw new Error('Invalid installed app icon.')
      const url = new URL(rawUrl),
        api = new URL(apiOrigin)
      if (
        url.origin !== api.origin ||
        (url.protocol !== 'https:' &&
          !(api.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(api.hostname))) ||
        url.pathname !== `/partners/branding/${value.partnerId}/${endpoint}` ||
        url.username ||
        url.password ||
        url.hash ||
        url.searchParams.get('v') !== hash ||
        [...url.searchParams.keys()].some((key) => key !== 'v')
      )
        throw new Error('Unapproved installed app icon URL.')
    }
    appIcon = candidate as unknown as PartnerAppIcon
  }
  return {
    branding: {
      ...parseCommunityBranding(value),
      ...(value.hideLanguageChat !== undefined ? { hideLanguageChat: value.hideLanguageChat === true } : {}),
      ...(value.hideGlobalChat !== undefined ? { hideGlobalChat: value.hideGlobalChat === true } : {}),
      ...(value.useCommunityPrefix !== undefined ? { useCommunityPrefix: value.useCommunityPrefix === true } : {}),
      ...(value.communityBrandOnly !== undefined ? { communityBrandOnly: value.communityBrandOnly === true } : {}),
      ...(value.launcherTheme !== undefined
        ? { launcherTheme: value.launcherTheme as 'latest' | 'vgui2' }
        : {}),
      partnerId: value.partnerId,
      customScoreboardEnabled: value.customScoreboardEnabled !== false,
      ...(typeof value.priorityPaymentMethod === 'string' ? { priorityPaymentMethod: value.priorityPaymentMethod } : {}),
      disableEmailCollection: value.disableEmailCollection === true,
      offerCs13Installer: value.offerCs13Installer === true,
      hideNativeHelperSetup: value.hideNativeHelperSetup === true,
      hideGameDownloads: value.hideGameDownloads === true,
      requireWebHelper: value.requireWebHelper === true,
      playWithBotsEnabled: value.playWithBotsEnabled !== false,
      ...(value.playWithBotsBesideCustom === true ? { playWithBotsBesideCustom: true } : {}),
      ...(value.noBetCs13RaceToFive === true ? { noBetCs13RaceToFive: true } : {}),
      ...(value.customKnifeRound === true ? { customKnifeRound: true } : {}),
      unlockGameConfig: value.unlockGameConfig === true,
      ...(value.hideCommunityChat !== undefined
        ? { hideCommunityChat: value.hideCommunityChat as boolean }
        : {}),
      ...(value.desktopAppEnabled !== undefined
        ? { desktopAppEnabled: value.desktopAppEnabled as boolean }
        : {}),
      ...(value.appName !== undefined ? { appName: appName as string | null } : {}),
      ...(value.appIcon !== undefined ? { appIcon } : {}),
      primaryColor: value.primaryColor,
      secondaryColor: value.secondaryColor,
      tertiaryColor: value.tertiaryColor,
      musicMufflePercent: (value.musicMufflePercent as number | undefined) ?? 100,
      musicVolumePercent: (value.musicVolumePercent as number | undefined) ?? 50,
      musicAudioRevision: (value.musicAudioRevision as number | undefined) ?? 1,
      ...(value.musicUrl !== undefined ? { musicUrl: musicUrl as string | null } : {}),
      backgroundUrl: backgroundUrl as string | null,
      backgroundKind: backgroundKind as 'image' | 'video' | null,
      loginBackgroundUrl: loginBackgroundUrl as string | null,
      loginBackgroundKind: loginBackgroundKind as 'image' | 'video' | null,
      logoUrl: logoUrl as string | null,
      showPapamoGamesLogo: (value.showPapamoGamesLogo as boolean | undefined) ?? true
    },
    currency,
    shop,
    vip
  }
}
