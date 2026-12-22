import type { HighlightTag, ReelText } from 'hlviewer.js/reel'
import { translate, type SupportedLanguageCode } from '../i18n/i18n'

/** The reel's timeline and clip wording in the player's language. */
export function reelText(language: SupportedLanguageCode): ReelText {
  const t = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(language, key, params)
  const tags: Record<HighlightTag, string> = {
    ace: t('reel.tag.ace'),
    '4k': '4k',
    '3k': '3k',
    '2k': '2k',
    clutch: t('reel.tag.clutch'),
    knife: t('reel.tag.knife'),
    headshots: t('reel.tag.headshots'),
    opening: t('reel.tag.opening')
  }
  return {
    roundPrefix: (round) => t('reel.roundPrefix', { round }),
    killed: (name, detail) => t('reel.killed', { name, detail }),
    killedBy: (name, detail) => t('reel.killedBy', { name, detail }),
    died: t('reel.died'),
    weaponDetail: (weapon, headshot) => (headshot ? t('reel.headshot', { weapon }) : weapon),
    bombPlanted: t('reel.bombPlanted'),
    bombDefused: t('reel.bombDefused'),
    bombExploded: t('reel.bombExploded'),
    tag: (tag) => tags[tag],
    clipTitle: (list, round) =>
      t('reel.clipTitle', { tags: list.join(' ') || t('reel.kills'), round }),
    ctWin: t('reel.ctWin'),
    tWin: t('reel.tWin'),
    noWinner: t('reel.noWinner'),
    roundTooltip: (round, winner) => t('reel.roundTooltip', { round, winner }),
    highlightTooltip: (index, title) => t('reel.highlightTooltip', { index, title }),
    clickClip: t('reel.clickClip'),
    clickRound: t('reel.clickRound'),
    sectionTooltip: (length, atLimit) =>
      t(atLimit ? 'reel.sectionMax' : 'reel.section', { length }),
    shiftClickAdjacent: t('reel.shiftClickAdjacent'),
    sectionTooLong: (length) => t('reel.sectionTooLong', { length })
  }
}
