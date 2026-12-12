import type { JSX } from 'react'
import { ModalDialog } from '../renderer/src/components/ui/ModalDialog'
import { Button } from '../renderer/src/components/ui/Button'
import { useTranslation } from '../renderer/src/features/i18n/i18n'
import { navigateToPartnerLogin } from './browser-auth'
import { usePartnerLoginStore } from './partner-login.store'

// A hosted partner page has no normal sign-in to fall back to. Say why the
// sign-in failed before sending the player back, so the return is not a silent loop.
export function PartnerLoginFailure({ returnUrl }: { returnUrl: string }): JSX.Element {
  const { t } = useTranslation()
  const error = usePartnerLoginStore((state) => state.error)
  const back = (): void => navigateToPartnerLogin(returnUrl)
  return (
    <ModalDialog
      open
      labelledBy="partner-login-failure-title"
      onClose={back}
      className="max-w-lg p-6"
      vguiTitlebar={false}
    >
      <h2 id="partner-login-failure-title" className="text-2xl font-semibold">
        {t('partnerLogin.title')}
      </h2>
      <p className="mt-4 min-h-16 text-sm text-rose-300" role="alert">
        {t(`partnerLogin.${error ?? 'failed'}`)}
      </p>
      <Button className="mt-3 w-full" onClick={back}>
        {t('partnerLogin.returnToPartner', { partner: new URL(returnUrl).hostname })}
      </Button>
    </ModalDialog>
  )
}
