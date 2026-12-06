import preview from '../../assets/custom-scoreboard-preview.png'
import type { JSX } from 'react'
import { AppearanceSettingRow } from './AppearanceSettingRow'
import { useTranslation } from '../i18n/i18n'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { useGameSettingsStore } from './game-settings.store'

export function CustomScoreboardSetting(): JSX.Element {
  const { t } = useTranslation()
  const enabled = useGameSettingsStore((state) => state.customScoreboardEnabled)
  const communityDefault = usePartnerBrandingStore((state) => state.branding?.customScoreboardEnabled ?? true)
  const status = useGameSettingsStore((state) => state.customScoreboardStatus)
  const save = useGameSettingsStore((state) => state.setCustomScoreboard)
  return (
    <AppearanceSettingRow
      label={t('settings.scoreboard')}
      preview={preview}
      checked={enabled ?? communityDefault}
      disabled={status === 'saving'}
      onChange={(value) => void save(value)}
    />
  )
}
