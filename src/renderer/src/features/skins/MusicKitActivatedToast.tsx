import { Button } from '../../components/ui/Button'
import { useTranslation } from '../i18n/i18n'

export function MusicKitActivatedToast({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span>{t('music.activated')}</span>
      <Button variant="secondary" className="h-7 px-2 text-xs" onClick={onOpen}>
        {t('music.openMixer')}
      </Button>
    </div>
  )
}
