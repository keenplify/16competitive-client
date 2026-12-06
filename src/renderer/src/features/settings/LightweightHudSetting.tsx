import type { JSX } from 'react'
import { AppearanceSettingRow } from './AppearanceSettingRow'
import { useTranslation } from '../i18n/i18n'
import { useGameSettingsStore } from './game-settings.store'

export function LightweightHudSetting(): JSX.Element {
  const { t } = useTranslation()
  const enabled = useGameSettingsStore((state) => state.lightweightHud)
  const status = useGameSettingsStore((state) => state.lightweightHudStatus)
  const save = useGameSettingsStore((state) => state.setLightweightHud)
  return (
    <AppearanceSettingRow
      label={t('settings.lightweightHud')}
      checked={enabled}
      disabled={status === 'saving'}
      onChange={(value) => void save(value)}
    />
  )
}
