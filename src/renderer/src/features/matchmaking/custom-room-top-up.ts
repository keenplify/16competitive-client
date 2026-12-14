// The backend names the currency and the amount in this sentence; see assertTopUpGate there.
const REQUIRED = /^Top up at least ([A-Z]{3}) (\d+(?:\.\d{1,2})?) /

type TopUpKey = 'customRoom.topUpRequired' | 'customRoom.betInsufficient'
/** The translation lookup for one language, so this stays free of the renderer catalog. */
export type TopUpText = (key: TopUpKey, params?: Record<string, string>) => string

/** The translated "top up first" message for a backend refusal, or null when it is another error. */
export function topUpRequiredText(message: string, language: string, text: TopUpText): string | null {
  const match = REQUIRED.exec(message)
  if (!match) return null
  let amount = `${match[1]} ${match[2]}`
  try {
    amount = new Intl.NumberFormat(language, { style: 'currency', currency: match[1] }).format(
      Number(match[2])
    )
  } catch {
    // An unknown currency code keeps the plain amount.
  }
  return text('customRoom.topUpRequired', { amount })
}

/** True when a shown custom game error is one a top-up resolves, so a Top up button belongs beside it. */
export function customRoomErrorOffersTopUp(error: string | null, text: TopUpText): boolean {
  if (!error) return false
  if (error === text('customRoom.betInsufficient')) return true
  const [before, after = ''] = text('customRoom.topUpRequired').split('{{amount}}')
  return (
    error.length > before.length + after.length && error.startsWith(before) && error.endsWith(after)
  )
}
