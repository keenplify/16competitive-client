import { HelpTooltip } from '../../components/ui/HelpTooltip'
import { useTranslation } from '../i18n/i18n'
import emblem from '../../../../../resources/pmguard/emblem-v3.png'

export function PguardBadge(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <HelpTooltip text={t('pguard.protected')}>
      <img className="size-5 object-contain" src={emblem} alt="" />
    </HelpTooltip>
  )
}
