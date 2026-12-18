import type { JSX } from 'react'
import { DialogHelpButton } from '../../components/ui/DialogHelpButton'
import { useTranslation } from '../i18n/i18n'
import { useModeExplainerStore } from './mode-explainer.store'
import { backendMode, roomHalfRounds, type RoomModeChoice } from './winter-ffa-label'

export function CustomGameModeHelp({
  mode,
  modeName,
  className
}: {
  mode: RoomModeChoice
  modeName: string
  className?: string
}): JSX.Element {
  const { t } = useTranslation()
  const showPreview = useModeExplainerStore((state) => state.showPreview)

  return (
    <DialogHelpButton
      className={className}
      label={`${t('modeExplainer.title')} (${modeName})`}
      onClick={() =>
        showPreview(backendMode(mode), {
          halfRounds: roomHalfRounds(mode),
          winter: mode === 'winter_ffa'
        })
      }
    />
  )
}
