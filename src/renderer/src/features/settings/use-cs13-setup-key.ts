import { useAuthStore } from '../auth/auth.store'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { hasPartnerPageContext } from '../partner-branding/partner-identity'

export function useCs13SetupKey(): string | null {
  const session = useAuthStore((s) => s.session)
  const policy = usePartnerBrandingStore()
  if (!session || policy.accountId !== session.player.id || !policy.resolved || !policy.vipResolved)
    return null
  const community = policy.branding ?? policy.joinedBranding
  if (
    community
      ? community.offerCs13Installer !== true
      : session.partnerLogin ||
        hasPartnerPageContext() ||
        location.hostname.endsWith('.olaguergeyming.com')
  )
    return null
  if (
    !/Win|Linux|Mac/i.test(navigator.platform) ||
    /Android/i.test(navigator.userAgent) ||
    (/Mac/i.test(navigator.platform) && navigator.maxTouchPoints > 1)
  )
    return null
  return `16competitive.cs13-setup.v1.${session.player.id}.${community?.partnerId ?? 'public'}`
}
