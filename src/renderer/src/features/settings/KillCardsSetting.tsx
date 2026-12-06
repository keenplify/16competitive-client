import preview from '../../assets/kill-cards-preview.png'
import type { JSX } from 'react'
import { AppearanceSettingRow } from './AppearanceSettingRow'
import { useTranslation } from '../i18n/i18n'
import { useGameSettingsStore } from './game-settings.store'

export function KillCardsSetting(): JSX.Element {
  const { t } = useTranslation()
  const enabled = useGameSettingsStore((state) => state.killCardsEnabled)
  const saving = useGameSettingsStore((state) => state.killCardsSaving)
  const enhancements = useGameSettingsStore((state) => state.nextClientIntegrationEnabled)
  const save = useGameSettingsStore((state) => state.setKillCards)
  return (
    <AppearanceSettingRow
      label={t('settings.killCards')}
      preview={preview}
      checked={enabled}
      disabled={saving || !enhancements}
      onChange={(value) => void save(value)}
    />
  )
}
