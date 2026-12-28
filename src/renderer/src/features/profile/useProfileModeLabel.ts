import { communityModeName } from '../../../../shared/matchmaking'
import { useTranslation } from '../i18n/i18n'
export function useProfileModeLabel(): (id: string) => string {
  const { t } = useTranslation()
  const modeLabel = (id: string): string => {
    const named = communityModeName(id)
    if (named) return named
    switch (id) {
      case '5v5':
      case 'ranked':
        return t('profile.modeCompetitive')
      case 'unrated':
        return t('profile.modeUnrated')
      case 'casual':
        return t('profile.modeCasual')
      case 'legacy':
        return 'Legacy'
      case 'legacy_3v3':
        return 'Legacy 3v3'
      case 'cs13_1v1':
        return 'CS 1.3 1v1'
      case 'cs13_3v3':
        return 'CS13'
      case '2v2':
        return '2v2'
      case 'ffa':
        return 'FFA'
      case 'arena':
        return 'Arena'
      default:
        return id
    }
  }
  return modeLabel
}
