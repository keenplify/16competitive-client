export type WithdrawalField = {
  key: string
  label: string
  required: boolean
  maxLength: number
  placeholder?: string
}

export type WithdrawalChannel = {
  id: string
  name: string
  iconDataUrl: string | null
  instructions: string
  fields: WithdrawalField[]
}

export type WithdrawalAccount = {
  channelId: string
  details: Record<string, string>
}

export const walletStatementKinds = [
  'TOP_UPS',
  'EARNINGS',
  'BETS',
  'REWARDS',
  'PURCHASES',
  'WITHDRAWALS',
  'OTHER',
  'EARLIER'
] as const
export type WalletStatementKind = (typeof walletStatementKinds)[number]

/** One wallet change: the P-Cash that moved and the withdrawable money that moved with it. */
export type WalletStatementEntry = {
  at: string
  source: string
  pCash: number
  valueMinor: number
}

/** Wallet changes of one kind, with their totals. `count` may exceed the entries listed. */
export type WalletStatementGroup = {
  kind: WalletStatementKind
  pCash: number
  valueMinor: number
  count: number
  entries: WalletStatementEntry[]
}

/**
 * Where the wallet's P-Cash came from and what can be withdrawn. Money is in the smallest
 * unit of `currency`: the community's own currency, or US dollars without one.
 */
export type WalletStatement = {
  currency: string
  balancePCash: number
  withdrawablePCash: number
  withdrawableMinor: number
  groups: WalletStatementGroup[]
}

export type WithdrawalOptions = {
  enabled: boolean
  balancePCash: number
  /** P-Cash backed by money the player paid; the rest of the balance can only be spent. */
  withdrawablePCash: number
  /** Null from a server that does not send one, or when withdrawals are off. */
  statement: WalletStatement | null
  pCashPerUsd: number
  channels: WithdrawalChannel[]
  account: WithdrawalAccount | null
}

export type WithdrawalStatus = 'REQUESTED' | 'PENDING' | 'SENT' | 'PAID' | 'CANCELLED'

export type WithdrawalRequest = {
  id: string
  amountUsdCents: number
  status: WithdrawalStatus
  channel: string
  destination: string
  reference: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export type CreateWithdrawalInput = {
  amountPCash: number
  channelId: string
  details: Record<string, string>
  requestKey: string
}

export type WithdrawalResult = {
  payout: WithdrawalRequest
  account: WithdrawalAccount
  balancePCash: number
  withdrawablePCash: number
}

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const statuses: readonly WithdrawalStatus[] = ['REQUESTED', 'PENDING', 'SENT', 'PAID', 'CANCELLED']
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  return value as Record<string, unknown>
}
const safeInteger = (value: unknown, min: number, max: number): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max)
    throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  return value
}
const text = (value: unknown, max: number): string => {
  if (typeof value !== 'string' || value.length > max)
    throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  return value
}
const optionalText = (value: unknown): string | null => {
  if (value === null || value === undefined) return null
  if (typeof value !== 'string') throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  return value
}
export const validateWithdrawalId = (value: unknown): string => {
  if (typeof value !== 'string' || !uuidPattern.test(value))
    throw new Error('INVALID_WITHDRAWAL_REQUEST')
  return value
}
export const validateWithdrawalAmount = (value: unknown): number => {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > 2_147_483_647
  )
    throw new Error('INVALID_WITHDRAWAL_AMOUNT')
  return value
}
export const validateWithdrawalDetails = (value: unknown): Record<string, string> => {
  const data = object(value)
  const entries = Object.entries(data)
  if (entries.length > 20) throw new Error('INVALID_WITHDRAWAL_ACCOUNT')
  const details: Record<string, string> = {}
  for (const [key, raw] of entries) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(key) || typeof raw !== 'string' || raw.length > 200)
      throw new Error('INVALID_WITHDRAWAL_ACCOUNT')
    details[key] = raw
  }
  return details
}
export const validateCreateWithdrawal = (value: unknown): CreateWithdrawalInput => {
  const data = object(value)
  return {
    amountPCash: validateWithdrawalAmount(data.amountPCash),
    channelId: validateWithdrawalId(data.channelId),
    details: validateWithdrawalDetails(data.details),
    requestKey: validateWithdrawalId(data.requestKey)
  }
}

const parseField = (value: unknown): WithdrawalField => {
  const field = object(value)
  return {
    key: text(field.key, 40),
    label: text(field.label, 80),
    required: field.required !== false,
    maxLength: safeInteger(field.maxLength ?? 120, 1, 200),
    ...(typeof field.placeholder === 'string' ? { placeholder: text(field.placeholder, 120) } : {})
  }
}
const parseChannel = (value: unknown): WithdrawalChannel => {
  const channel = object(value)
  if (!Array.isArray(channel.fields)) throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  if (
    channel.iconDataUrl !== null &&
    channel.iconDataUrl !== undefined &&
    typeof channel.iconDataUrl !== 'string'
  )
    throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  return {
    id: validateWithdrawalId(channel.id),
    name: text(channel.name, 80),
    iconDataUrl: typeof channel.iconDataUrl === 'string' ? text(channel.iconDataUrl, 360000) : null,
    instructions: typeof channel.instructions === 'string' ? text(channel.instructions, 1000) : '',
    fields: channel.fields.map(parseField)
  }
}
const parseAccount = (value: unknown): WithdrawalAccount => {
  const account = object(value)
  return {
    channelId: validateWithdrawalId(account.channelId),
    details: validateWithdrawalDetails(account.details)
  }
}
const parseRequest = (value: unknown): WithdrawalRequest => {
  const request = object(value)
  if (!statuses.includes(request.status as WithdrawalStatus))
    throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  return {
    id: validateWithdrawalId(request.id),
    amountUsdCents: safeInteger(request.amountUsdCents, 1, 2_147_483_647),
    status: request.status as WithdrawalStatus,
    channel: text(request.channel, 80),
    destination: text(request.destination, 2000),
    reference: optionalText(request.reference),
    notes: optionalText(request.notes),
    createdAt: text(request.createdAt, 64),
    updatedAt: text(request.updatedAt, 64)
  }
}
/**
 * The server decides how much can be withdrawn. A server that does not say (an older one)
 * leaves the whole balance, and the amount is never more than the balance or below zero.
 */
const withdrawable = (value: unknown, balancePCash: number): number => {
  const balance = Math.max(0, balancePCash)
  return value === undefined || value === null
    ? balance
    : Math.min(balance, safeInteger(value, 0, 2_147_483_647))
}
const INT_MIN = -2_147_483_648
const INT_MAX = 2_147_483_647
const MONEY_MAX = 9_000_000_000_000
const parseStatementEntry = (value: unknown): WalletStatementEntry => {
  const entry = object(value)
  if (Number.isNaN(Date.parse(text(entry.at, 64)))) throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  return {
    at: text(entry.at, 64),
    source: text(entry.source, 64),
    pCash: safeInteger(entry.pCash, INT_MIN, INT_MAX),
    valueMinor: safeInteger(entry.valueMinor, -MONEY_MAX, MONEY_MAX)
  }
}
const parseStatementGroup = (value: unknown): WalletStatementGroup => {
  const group = object(value)
  if (
    !walletStatementKinds.includes(group.kind as WalletStatementKind) ||
    !Array.isArray(group.entries) ||
    group.entries.length > 200
  )
    throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  return {
    kind: group.kind as WalletStatementKind,
    pCash: safeInteger(group.pCash, INT_MIN, INT_MAX),
    valueMinor: safeInteger(group.valueMinor, -MONEY_MAX, MONEY_MAX),
    count: safeInteger(group.count, 0, 1_000_000),
    entries: group.entries.map(parseStatementEntry)
  }
}
/** The statement is extra information: a missing one is fine, a malformed one is refused. */
export const parseWalletStatement = (value: unknown): WalletStatement | null => {
  if (value === null || value === undefined) return null
  const statement = object(value)
  if (
    typeof statement.currency !== 'string' ||
    !/^[A-Z]{3}$/.test(statement.currency) ||
    !Array.isArray(statement.groups) ||
    statement.groups.length > walletStatementKinds.length
  )
    throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  const groups = statement.groups.map(parseStatementGroup)
  if (new Set(groups.map((group) => group.kind)).size !== groups.length)
    throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  return {
    currency: statement.currency,
    balancePCash: safeInteger(statement.balancePCash, INT_MIN, INT_MAX),
    withdrawablePCash: safeInteger(statement.withdrawablePCash, 0, INT_MAX),
    withdrawableMinor: safeInteger(statement.withdrawableMinor, 0, MONEY_MAX),
    groups
  }
}
export const parseWithdrawalOptions = (value: unknown): WithdrawalOptions => {
  const options = object(value)
  if (!Array.isArray(options.channels)) throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  const balancePCash = safeInteger(options.balancePCash, -2_147_483_648, 2_147_483_647)
  return {
    enabled: options.enabled === true,
    balancePCash,
    withdrawablePCash: withdrawable(options.withdrawablePCash, balancePCash),
    statement: parseWalletStatement(options.statement),
    pCashPerUsd: safeInteger(options.pCashPerUsd, 1, 1_000_000),
    channels: options.channels.map(parseChannel),
    account:
      options.account === null || options.account === undefined
        ? null
        : parseAccount(options.account)
  }
}
export const parseWithdrawalHistory = (value: unknown): WithdrawalRequest[] => {
  const data = object(value)
  if (!Array.isArray(data.requests)) throw new Error('INVALID_WITHDRAWAL_RESPONSE')
  return data.requests.map(parseRequest)
}
export const parseWithdrawalResult = (value: unknown): WithdrawalResult => {
  const data = object(value)
  const balancePCash = safeInteger(data.balancePCash, -2_147_483_648, 2_147_483_647)
  return {
    payout: parseRequest(data.payout),
    account: parseAccount(data.account),
    balancePCash,
    withdrawablePCash: withdrawable(data.withdrawablePCash, balancePCash)
  }
}
