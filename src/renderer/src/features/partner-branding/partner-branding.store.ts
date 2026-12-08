import { create } from 'zustand'
import type {
  CommunityShop,
  PartnerBranding,
  PartnerVipView
} from '../../../../shared/partner-branding'
import type { CommunityCurrency } from '../../../../shared/community-currency'

const preferenceKey = '16competitive.partner-theme-enabled'

const readPreference = (): boolean => {
  try {
    return window.localStorage.getItem(preferenceKey) !== 'false'
  } catch {
    return true
  }
}

interface PartnerBrandingState {
  accountId: string | null
  branding: PartnerBranding | null
  joinedBranding: PartnerBranding | null
  /** Community currency peg for the signed-in account (member-only). */
  currency: CommunityCurrency | null
  /** Shop policy for the signed-in account's community (member-only). */
  shop: CommunityShop | null
  /** VIP membership for the signed-in account (member-only). */
  vip: PartnerVipView | null
  vipResolved: boolean
  resolved: boolean
  enabled: boolean
  refresh: (accountId: string | null) => Promise<void>
  clear: () => void
  setEnabled: (enabled: boolean) => void
}

let requestSerial = 0

export const usePartnerBrandingStore = create<PartnerBrandingState>((set) => ({
  accountId: null,
  branding: null,
  joinedBranding: null,
  currency: null,
  shop: null,
  vip: null,
  vipResolved: false,
  resolved: false,
  enabled: readPreference(),
  refresh: async (accountId) => {
    const serial = ++requestSerial
    set((state) =>
      state.accountId === accountId
        ? state
        : { accountId, branding: null, joinedBranding: null, currency: null, shop: null, vip: null, vipResolved: false, resolved: false }
    )
    try {
      const joinedRequest =
        accountId && window.api.partnerBranding.getJoined
          ? window.api.partnerBranding.getJoined().catch(() => null)
          : Promise.resolve(null)
      const result = await window.api.partnerBranding.get()
      const joined = await joinedRequest
      if (serial === requestSerial)
        set({
          accountId,
          branding: result.branding,
          currency: result.currency ?? null,
          shop: result.shop ?? null,
          ...(joined ? { vip: joined.vip ?? null, vipResolved: true } : { vipResolved: false }),
          ...(joined ? { joinedBranding: joined.branding } : {}),
          resolved: true
        })
    } catch {
      // Keep the last verified palette during a transient connection failure.
      // A new account is always cleared before its own request starts.
      if (serial === requestSerial) set({ resolved: true, vipResolved: false })
    }
  },
  clear: () => {
    requestSerial++
    set({ accountId: null, branding: null, joinedBranding: null, currency: null, shop: null, vip: null, vipResolved: false, resolved: false })
  },
  setEnabled: (enabled) => {
    try {
      window.localStorage.setItem(preferenceKey, String(enabled))
    } catch {
      // The current session still reflects the player's choice.
    }
    set({ enabled })
  }
}))
