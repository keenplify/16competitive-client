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
        return 'CS 1.3 · 5v5'
      case 'legacy_3v3':
      case 'cs13_1v1':
        return 'CS 1.3 1v1'
      // The mode id predates the move to five-a-side; the matches are 5v5.
      case 'cs13_3v3':
        return 'CS 1.3 · 5v5'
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
