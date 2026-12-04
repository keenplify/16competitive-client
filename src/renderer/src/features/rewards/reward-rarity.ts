import type { RewardReceipt } from '../../../../shared/reward-inbox'
import { skinRarityOrder, skinRarity, type SkinRarity } from '../skins/skin-rarity'

export const rewardRarityColors: Record<SkinRarity, string> = {
  FIELD: '#d8e7fa',
  FORGE: '#7dd3fc',
  STRIKE: '#60a5fa',
  VANGUARD: '#c084fc',
  NEON: '#f472b6',
  CRIMSON: '#f87171',
  RELIC: '#fbbf24',
  VAULT: '#ffc16a'
}

/** Match the shop's display tiers; this never changes grant odds or entitlement. */
export function rewardRarity(reward: RewardReceipt): SkinRarity {
  if (reward.type === 'STICKER' && reward.stickerTier !== undefined)
    return skinRarityOrder[reward.stickerTier]
  if (reward.type === 'P_CASH') return 'RELIC'
  if (reward.type === 'POINTS') return 'FIELD'
  if (reward.type === 'SHOWCASE') return 'VANGUARD'
  return skinRarity({
    weaponKey: reward.weaponKey ?? '',
    pricePoints: reward.pricePoints ?? 0,
    pointsEnabled: reward.pointsEnabled ?? true,
    pricePCash: reward.pricePCash ?? null
  })
}
