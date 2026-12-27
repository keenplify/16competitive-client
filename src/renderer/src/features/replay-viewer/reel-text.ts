import type { HighlightTag, ReelText } from 'hlviewer.js/reel'
import { translate, type SupportedLanguageCode } from '../i18n/i18n'

/** The game's messages for a round's result and its bomb, by the names the recording has for them. */
const ANNOUNCEMENTS: Partial<Record<string, Parameters<typeof translate>[1]>> = {
  '#Bomb_Planted': 'reel.announce.bombPlanted',
  '#Bomb_Defused': 'reel.announce.bombDefused',
  '#Target_Bombed': 'reel.announce.targetBombed',
  '#Target_Saved': 'reel.announce.targetSaved',
  '#Terrorists_Win': 'reel.announce.terroristsWin',
  '#CTs_Win': 'reel.announce.ctsWin',
  '#Round_Draw': 'reel.announce.roundDraw',
  '#All_Hostages_Rescued': 'reel.announce.hostagesRescued',
  '#Hostages_Not_Rescued': 'reel.announce.hostagesNotRescued',
  '#VIP_Escaped': 'reel.announce.vipEscaped',
  '#VIP_Assassinated': 'reel.announce.vipAssassinated',
  '#VIP_Not_Escaped': 'reel.announce.vipNotEscaped'
}

/** What a round's MVP earned it for, by the server's English wording in the recording. */
const MVP_AWARDS: Partial<Record<string, Parameters<typeof translate>[1]>> = {
  'Ace in the Hole': 'reel.mvp.ace',
  Quad: 'reel.mvp.quad',
  Triple: 'reel.mvp.triple',
  'Pain Train - damage': 'reel.mvp.damage',
  'Bullseye - headshots': 'reel.mvp.headshots',
  'Assistant - assists': 'reel.mvp.assists',
  'Entry Fragger': 'reel.mvp.entry',
  'Valuable Player': 'reel.mvp.valuable',
  'Ninja Defuse - enemies alive': 'reel.mvp.ninja'
}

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
    sectionTooLong: (length) => t('reel.sectionTooLong', { length }),
    announcement: (token) => {
      const key = ANNOUNCEMENTS[token]
      return key ? t(key) : null
    },
    roundMvp: ({ side, player, award, value }) => {
      const key = MVP_AWARDS[award]
      return [
        t('reel.mvp.win', { side: side === 'ct' ? 'CT' : 'T' }),
        // Put in after translating: a name is the player's own text.
        t('reel.mvp.player').split('{{name}}').join(player),
        `${key ? t(key) : award} (${value})`
      ]
    }
  }
}
