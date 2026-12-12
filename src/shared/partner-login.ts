export interface PartnerLoginPreview {
  proof: string
  expiresAt: string
  partnerId: string
  partnerName: string
  username: string
  email: string | null
}
const PROOF_LIFETIME_MS = 10 * 60_000

// The server enforces the proof's real expiry. A player's clock can be wrong by
// seconds or hours, so a server expiry that falls outside the local window gets
// a full local lifetime instead of failing the sign-in.
const localProofExpiry = (serverExpiresAt: string): string => {
  const now = Date.now()
  const server = Date.parse(serverExpiresAt)
  return server > now && server <= now + PROOF_LIFETIME_MS
    ? serverExpiresAt
    : new Date(now + PROOF_LIFETIME_MS).toISOString()
}

export function parsePartnerLoginPreview(value: unknown, partnerId: string): PartnerLoginPreview {
  if (!value || typeof value !== 'object') throw new Error('INVALID_PARTNER_HANDOFF')
  const v = value as Record<string, unknown>
  if (
    typeof v.proof !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(v.proof) ||
    v.partnerId !== partnerId ||
    typeof v.expiresAt !== 'string' ||
    !Number.isFinite(Date.parse(v.expiresAt)) ||
    typeof v.partnerName !== 'string' ||
    v.partnerName.length > 128 ||
    typeof v.username !== 'string' ||
    !v.username.trim() ||
    v.username.length > 128 ||
    (v.email !== null && (typeof v.email !== 'string' || v.email.length > 254))
  )
    throw new Error('INVALID_PARTNER_HANDOFF')
  return {
    proof: v.proof,
    expiresAt: localProofExpiry(v.expiresAt),
    partnerId,
    partnerName: v.partnerName,
    username: v.username,
    email: v.email as string | null
  }
}
