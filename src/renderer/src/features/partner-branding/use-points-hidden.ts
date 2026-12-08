import { usePartnerBrandingStore } from './partner-branding.store'

/** True when the signed-in account's community hides Points from its members. */
export function usePointsHidden(): boolean {
  return usePartnerBrandingStore((state) => state.shop?.pointsDisabled === true)
}
