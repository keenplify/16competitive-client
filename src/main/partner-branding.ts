import { validateCommunityJoin } from '../shared/community-directory'
import { getSessionToken } from './auth'
import { API_BASE_URL } from './config'
import { getIcafeBranchInfo, getVerifiedBranchPartnerId } from './icafe-branch'
import { detectDownloadPartner } from './partner-attribution'
import { parsePartnerBranding, type PartnerBrandingResponse } from '../shared/partner-branding'

export const getPartnerBranding = async (
  communityId?: string
): Promise<PartnerBrandingResponse> => {
  if (communityId !== undefined) validateCommunityJoin(communityId, null)
  const token = getSessionToken()
  const partnerId =
    communityId ??
    (token ? null : ((await getVerifiedBranchPartnerId()) ?? (await detectDownloadPartner())))
  if (!token && !partnerId) return { branding: null, currency: null }
  const path =
    token && !communityId ? '/partners/branding/me' : `/partners/branding/public/${partnerId}`
  const response = await fetch(new URL(path, API_BASE_URL), {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    signal: AbortSignal.timeout(10_000)
  })
  if (!response.ok) throw new Error(`Partner branding request failed (${response.status}).`)
  const body: unknown = await response.json()
  if (getSessionToken() !== token) throw new Error('Session changed.')
  const result = parsePartnerBranding(body, API_BASE_URL)
  if (communityId && result.branding && result.branding.partnerId !== communityId)
    throw new Error('INVALID_COMMUNITY')
  return result
}

/** Resolve the authenticated community when the managed install is requested. */
export async function isCs13InstallOffered(): Promise<boolean> {
  const token = getSessionToken()
  if (!token) return false
  try {
    const { branding } = await getPartnerBranding()
    if (branding) return getSessionToken() === token && branding.offerCs13Installer === true
    const [downloadPartner, branch] = await Promise.all([
      detectDownloadPartner(),
      getIcafeBranchInfo()
    ])
    return getSessionToken() === token && !downloadPartner && !branch.hasConfig
  } catch {
    return false
  }
}
