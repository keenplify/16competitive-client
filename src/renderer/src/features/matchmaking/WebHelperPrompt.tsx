import type { JSX } from 'react'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { useTranslation } from '../i18n/i18n'
import { useWebHelperPromptStore } from './web-helper-prompt.store'
import { WebHelperSetup } from './WebHelperSetup'

export function WebHelperPrompt({ onContinue }: { onContinue: () => void }): JSX.Element {
  const { t } = useTranslation()
  const open = useWebHelperPromptStore((state) => state.open)
  const close = useWebHelperPromptStore((state) => state.close)
  return (
    <ModalDialog
      open={open}
      onClose={close}
      label={t('webHelper.cs13Required')}
      className="max-w-lg"
      vguiTitlebar={false}
    >
      <div className="p-6 text-white sm:p-8">
        <h2 className="text-xl font-semibold">{t('webHelper.cs13Required')}</h2>
        <WebHelperSetup
          className="mt-4"
          onContinue={() => {
            close()
            onContinue()
          }}
        />
      </div>
    </ModalDialog>
  )
}
