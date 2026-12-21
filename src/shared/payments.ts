export const PCASH_PER_USDT = 100

/** Whole-dollar purchases, entered in P-Cash in the renderer. */
export const usdFromPCash = (value: string): number | null => {
  if (!/^\d+$/.test(value)) return null
  const amount = Number(value)
  return Number.isSafeInteger(amount) &&
    amount >= 100 &&
    amount <= 1_000_000 &&
    amount % PCASH_PER_USDT === 0
    ? amount / PCASH_PER_USDT
    : null
}

export type PaymentStatus = 'CREATING' | 'PENDING' | 'CREDITED' | 'FAILED' | 'EXPIRED' | 'CANCELLED'

export type PaymentProvider = 'paymento' | 'paymongo' | 'polar'
export const validatePaymentProvider = (value: unknown): PaymentProvider => {
  if (value === undefined || value === 'paymento') return 'paymento'
  if (value === 'paymongo') return value
  if (value === 'polar') return value
  throw new Error('INVALID_PAYMENT_REQUEST')
}
export interface PaymentOrder {
  provider?: PaymentProvider
  chargeMinor?: number
  currency?: 'PHP' | 'USD'
  minorPerUsd?: number
  id: string
  amount: number
  pCashAmount: number
  status: PaymentStatus
  providerStatus: string | null
  createdAt: string
  checkoutUrl: string | null
  checkoutExpiresAt?: string
}

export interface PaymentSnapshot {
  enabled: boolean
  pCash: number
  orders: PaymentOrder[]
  manual?: ManualSnapshot
  paymongo?: {
    communityId?: string | null
    enabled: boolean
    currency: 'PHP'
    minorPerUsd: number | null
    orders: PaymentOrder[]
  }
  polar?: {
    communityId?: string | null
    enabled: boolean
    currency: 'USD'
    orders: PaymentOrder[]
  }
}

const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('INVALID_PAYMENT_RESPONSE')
  return value as Record<string, unknown>
}

export const validatePaymentId = (id: unknown): string => {
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
    throw new Error('INVALID_PAYMENT_REQUEST')
  }
  return id
}

/** Round local amounts offered by a community that sells top-ups in its own currency. */
export const LOCAL_TOP_UP_PRESETS = [100, 200, 300, 500, 1000, 2000, 3000, 5000] as const

/** P-Cash a local transfer buys at the exchange rate, rounded down. Mirrors the backend. */
export const pCashFromLocalMinor = (localMinor: number, minorPerUsd: number): number =>
  Math.floor((localMinor * PCASH_PER_USDT) / minorPerUsd)

/** Whole local units typed by the player -> minor units, or null when the backend would refuse it. */
export const localMinorFromAmount = (
  value: string,
  minorPerUsd: number,
  // A currency sold at a fixed price may set its own smallest top-up, in minor units.
  minTopUpMinor?: number
): number | null => {
  if (!/^\d{1,9}$/.test(value)) return null
  const localMinor = Number(value) * 100
  const pCash = pCashFromLocalMinor(localMinor, minorPerUsd)
  return (minTopUpMinor ? localMinor >= minTopUpMinor && pCash >= 1 : pCash >= PCASH_PER_USDT) &&
    localMinor <= 10_000 * minorPerUsd
    ? localMinor
    : null
}

export const validateLocalMinor = (value: unknown): number => {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 100 ||
    value > 1_000_000_000 ||
    value % 100 !== 0
  )
    throw new Error('INVALID_PAYMENT_AMOUNT')
  return value
}

export const validatePaymentAmount = (amount: unknown): number => {
  if (
    typeof amount !== 'number' ||
    !Number.isSafeInteger(amount) ||
    amount < 1 ||
    amount > 10_000
  ) {
    throw new Error('INVALID_PAYMENT_AMOUNT')
  }
  return amount
}

export const parsePaymentOrder = (value: unknown): PaymentOrder => {
  const data = object(value)
  const provider = validatePaymentProvider(data.provider)
  if (
    provider === 'paymongo' &&
    (data.currency !== 'PHP' ||
      typeof data.chargeMinor !== 'number' ||
      !Number.isSafeInteger(data.chargeMinor) ||
      data.chargeMinor < 100 ||
      data.chargeMinor > 999999999)
  )
    throw new Error('INVALID_PAYMENT_RESPONSE')
  const id = validatePaymentId(data.id)
  const amount = validatePaymentAmount(data.amount)
  if ((provider === 'paymongo' || provider === 'polar') && data.pCashAmount !== amount * PCASH_PER_USDT)
    throw new Error('INVALID_PAYMENT_RESPONSE')
  if (
    typeof data.pCashAmount !== 'number' ||
    !Number.isSafeInteger(data.pCashAmount) ||
    data.pCashAmount < 1 ||
    data.pCashAmount > 1_000_000
  ) {
    throw new Error('INVALID_PAYMENT_RESPONSE')
  }
  if (
    !['CREATING', 'PENDING', 'CREDITED', 'FAILED', 'EXPIRED', 'CANCELLED'].includes(
      String(data.status)
    ) ||
    !(data.providerStatus === null || typeof data.providerStatus === 'string') ||
    typeof data.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(data.createdAt))
  ) {
    throw new Error('INVALID_PAYMENT_RESPONSE')
  }
  if (provider === 'paymongo' && data.checkoutUrl !== null) {
    if (typeof data.checkoutUrl !== 'string') throw new Error('INVALID_PAYMENT_RESPONSE')
    const url = new URL(data.checkoutUrl)
    if (
      url.origin !== 'https://pm.link' ||
      url.username ||
      url.password ||
      url.hash ||
      url.search ||
      !/^\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(url.pathname)
    )
      throw new Error('INVALID_PAYMENT_RESPONSE')
  } else if (provider === 'polar' && data.checkoutUrl !== null) {
    if (typeof data.checkoutUrl !== 'string') throw new Error('INVALID_PAYMENT_RESPONSE')
    const url = new URL(data.checkoutUrl)
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.hash ||
      !/^([a-z0-9-]+\.)*polar\.sh$/.test(url.hostname)
    )
      throw new Error('INVALID_PAYMENT_RESPONSE')
  } else if (data.checkoutUrl !== null) {
    if (typeof data.checkoutUrl !== 'string') throw new Error('INVALID_PAYMENT_RESPONSE')
    const url = new URL(data.checkoutUrl)
    if (
      url.origin !== 'https://app.paymento.io' ||
      url.pathname !== '/gateway' ||
      url.username ||
      url.password ||
      url.hash ||
      !/^[a-zA-Z0-9_-]{16,200}$/.test(url.searchParams.get('token') ?? '') ||
      [...url.searchParams.keys()].some((key) => key !== 'token') ||
      url.searchParams.getAll('token').length !== 1
    ) {
      throw new Error('INVALID_PAYMENT_RESPONSE')
    }
  }
  if (
    data.checkoutExpiresAt !== undefined &&
    (typeof data.checkoutExpiresAt !== 'string' ||
      !Number.isFinite(Date.parse(data.checkoutExpiresAt)))
  ) {
    throw new Error('INVALID_PAYMENT_RESPONSE')
  }
  return {
    id,
    ...(data.provider === undefined ? {} : { provider }),
    ...(provider === 'paymongo'
      ? { chargeMinor: data.chargeMinor as number, currency: 'PHP' as const }
      : provider === 'polar'
        ? { currency: 'USD' as const }
        : {}),
    amount,
    pCashAmount: data.pCashAmount,
    status: data.status as PaymentStatus,
    providerStatus: data.providerStatus as string | null,
    createdAt: data.createdAt,
    checkoutUrl:
      data.status === 'PENDING' &&
      (data.checkoutExpiresAt === undefined ||
        Date.parse(data.checkoutExpiresAt as string) > Date.now())
        ? (data.checkoutUrl as string | null)
        : null,
    ...(data.checkoutExpiresAt === undefined
      ? {}
      : { checkoutExpiresAt: data.checkoutExpiresAt as string })
  }
}

export const parsePaymentSnapshot = (value: unknown): PaymentSnapshot => {
  const data = object(value)
  if (
    typeof data.enabled !== 'boolean' ||
    typeof data.pCash !== 'number' ||
    !Number.isSafeInteger(data.pCash) ||
    data.pCash < 0 ||
    !Array.isArray(data.orders) ||
    data.orders.length > 10
  )
    throw new Error('INVALID_PAYMENT_RESPONSE')
  return {
    enabled: data.enabled,
    pCash: data.pCash,
    orders: data.orders.map(parsePaymentOrder),
    ...(data.paymongo === undefined ? {} : { paymongo: parsePaymongoSnapshot(data.paymongo) }),
    ...(data.polar === undefined ? {} : { polar: parsePolarSnapshot(data.polar) }),
    ...(data.manual === undefined ? {} : { manual: parseManualSnapshot(data.manual) })
  }
}

export interface ManualMethod {
  paymentUrl?: string | null
  communityId?: string | null
  id: string
  name: string
  currency: string
  minorPerUsd: number
  accountName: string
  accountNumber: string
  instructions: string
  qrImage: string | null
  /** The recipient credits submitted transfers by itself after a short delay. */
  autoApprove?: boolean
  /** Sold as round amounts of its own currency; P-Cash follows the exchange rate. */
  localAmounts?: boolean
  /** Smallest top-up in minor units, when the currency is sold at a fixed price. */
  minTopUpMinor?: number
}
export interface ManualOrder {
  id: string
  methodId: string
  method: Omit<ManualMethod, 'id'>
  amount: number
  pCashAmount: number
  transferMinor: number
  status: 'AWAITING_TRANSFER' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
  reference: string | null
  senderName: string | null
  reviewNote: string | null
  createdAt: string
  /** The server wants the whole transfer reference, not its first five characters. */
  fullReference?: boolean
}
export interface ManualSnapshot {
  methods: ManualMethod[]
  orders: ManualOrder[]
}
const text = (value: unknown, max: number): string => {
  if (typeof value !== 'string' || value.length > max) throw new Error('INVALID_PAYMENT_RESPONSE')
  return value
}
const integer = (value: unknown, max: number): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1 || value > max)
    throw new Error('INVALID_PAYMENT_RESPONSE')
  return value
}
const instructions = (value: unknown): Omit<ManualMethod, 'id'> => {
  const m = object(value)
  if (!['USD', 'PHP', 'EUR', 'GBP', 'SGD', 'MYR', 'THB', 'AUD', 'CAD'].includes(String(m.currency)))
    throw new Error('INVALID_PAYMENT_RESPONSE')
  if (
    m.qrImage !== null &&
    (typeof m.qrImage !== 'string' ||
      m.qrImage.length > 350000 ||
      !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(m.qrImage))
  )
    throw new Error('INVALID_PAYMENT_RESPONSE')
  if (m.paymentUrl != null) {
    const url = new URL(text(m.paymentUrl, 2048))
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !/(^|\.)gcash\.com$/i.test(url.hostname))
      throw new Error('INVALID_PAYMENT_RESPONSE')
  }
  return {
    ...(typeof m.paymentUrl === 'string' ? {paymentUrl:m.paymentUrl} : {}),
    ...(m.autoApprove === true ? { autoApprove: true } : {}),
    name: text(m.name, 60),
    currency: String(m.currency),
    minorPerUsd: integer(m.minorPerUsd, 100000),
    accountName: text(m.accountName, 120),
    accountNumber: text(m.accountNumber, 160),
    instructions: text(m.instructions, 1000),
    qrImage: m.qrImage as string | null
  }
}
export const parseManualOrder = (value: unknown): ManualOrder => {
  const o = object(value)
  if (
    !['AWAITING_TRANSFER', 'SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED'].includes(
      String(o.status)
    ) ||
    typeof o.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(o.createdAt))
  )
    throw new Error('INVALID_PAYMENT_RESPONSE')
  const method = instructions(o.method),
    amount = validatePaymentAmount(o.amount)
  const dollarSteps =
    o.pCashAmount === amount * PCASH_PER_USDT && o.transferMinor === amount * method.minorPerUsd
  const localAmount =
    typeof o.transferMinor === 'number' &&
    o.transferMinor % 100 === 0 &&
    o.pCashAmount === pCashFromLocalMinor(o.transferMinor, method.minorPerUsd)
  if (!dollarSteps && !localAmount) throw new Error('INVALID_PAYMENT_RESPONSE')
  return {
    id: validatePaymentId(o.id),
    methodId: validatePaymentId(o.methodId),
    method,
    amount,
    pCashAmount: integer(o.pCashAmount, 1000000),
    transferMinor: integer(o.transferMinor, 1000000000),
    status: o.status as ManualOrder['status'],
    ...(o.fullReference === true ? { fullReference: true } : {}),
    reference: o.reference === null ? null : text(o.reference, 120),
    senderName: o.senderName === null ? null : text(o.senderName, 120),
    reviewNote: o.reviewNote === null ? null : text(o.reviewNote, 500),
    createdAt: o.createdAt
  }
}
export const parseManualSnapshot = (value: unknown): ManualSnapshot => {
  const data = object(value)
  if (
    !Array.isArray(data.methods) ||
    data.methods.length > 20 ||
    !Array.isArray(data.orders) ||
    data.orders.length > 10
  )
    throw new Error('INVALID_PAYMENT_RESPONSE')
  return {
    methods: data.methods.map((value) => {
      const m = object(value)
      return { id: validatePaymentId(m.id), ...(m.communityId == null ? {} : {communityId:validatePaymentId(m.communityId)}), ...(m.localAmounts === true ? { localAmounts: true } : {}), ...(m.minTopUpMinor == null ? {} : { minTopUpMinor: integer(m.minTopUpMinor, 100000000) }), ...instructions(m) }
    }),
    orders: data.orders.map(parseManualOrder)
  }
}
export const validateTransferDetails = (senderName: unknown, reference: unknown) => {
  const sender = text(senderName, 120).trim(),
    ref = text(reference, 120).trim()
  // Five characters is the older prefix rule; the form asks for what the order needs.
  if (!sender || ref.length < 5 || ref.length > 64) throw new Error('INVALID_PAYMENT_DETAILS')
  return { senderName: sender, reference: ref }
}

const parsePaymongoSnapshot = (value: unknown): NonNullable<PaymentSnapshot['paymongo']> => {
  const data = object(value)
  if (
    typeof data.enabled !== 'boolean' ||
    data.currency !== 'PHP' ||
    !Array.isArray(data.orders) ||
    data.orders.length > 10 ||
    !(
      data.minorPerUsd === null ||
      (typeof data.minorPerUsd === 'number' &&
        Number.isSafeInteger(data.minorPerUsd) &&
        data.minorPerUsd >= 1 &&
        data.minorPerUsd <= 100000)
    )
  )
    throw new Error('INVALID_PAYMENT_RESPONSE')
  const orders = data.orders.map(parsePaymentOrder)
  if (orders.some((o) => o.provider !== 'paymongo')) throw new Error('INVALID_PAYMENT_RESPONSE')
  return {
    enabled: data.enabled,
    currency: 'PHP',
    ...(data.communityId == null ? {} : {communityId:validatePaymentId(data.communityId)}),
    minorPerUsd: data.minorPerUsd as number | null,
    orders
  }
}

const parsePolarSnapshot = (value: unknown): NonNullable<PaymentSnapshot['polar']> => {
  const data = object(value)
  if (
    typeof data.enabled !== 'boolean' ||
    data.currency !== 'USD' ||
    !Array.isArray(data.orders) ||
    data.orders.length > 10
  )
    throw new Error('INVALID_PAYMENT_RESPONSE')
  const orders = data.orders.map(parsePaymentOrder)
  if (orders.some((o) => o.provider !== 'polar')) throw new Error('INVALID_PAYMENT_RESPONSE')
  return {
    enabled: data.enabled,
    currency: 'USD',
    ...(data.communityId == null ? {} : {communityId:validatePaymentId(data.communityId)}),
    orders
  }
}

export type UnfinishedManualOrder = ManualOrder & { status: 'AWAITING_TRANSFER' | 'SUBMITTED' }

/**
 * The newest transfer top-up the player still has to finish or that waits for an
 * administrator, so the top-up screens can lead back to it after its popup closed.
 */
export const latestUnfinishedManualOrder = (
  snapshot: Pick<PaymentSnapshot, 'manual'> | null | undefined
): UnfinishedManualOrder | null =>
  (snapshot?.manual?.orders ?? [])
    .filter(
      (order): order is UnfinishedManualOrder =>
        order.status === 'AWAITING_TRANSFER' || order.status === 'SUBMITTED'
    )
    .reduce<UnfinishedManualOrder | null>(
      (latest, order) =>
        !latest || Date.parse(order.createdAt) > Date.parse(latest.createdAt) ? order : latest,
      null
    )
