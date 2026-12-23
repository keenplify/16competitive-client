import { stockStickerModelPath } from '../../../../shared/stock-sticker-models'
import type { CharacterTeam, Skin } from '../../../../shared/skins'

/** A built-in character as a previewable item; it has no first-person or world model. */
export function stockCharacterPreview(
  team: CharacterTeam,
  model: string,
  gameVersion: 'cs16' | 'cs13' = 'cs16'
): Skin {
  return {
    ...stockWeaponPreview(`player_${team}`, model.toUpperCase(), gameVersion),
    id: `stock:player_${team}:${model}`,
    viewModelPath: null,
    playerModelPath: `player/${model}/${model}.mdl`,
    worldModelPath: null
  }
}

export function stockWeaponPreview(
  weaponKey: string,
  name: string,
  gameVersion: 'cs16' | 'cs13' = 'cs16'
): Skin {
  const model = weaponKey === 'mp5navy' ? 'mp5' : weaponKey
  return {
    id: `stock:${weaponKey}`,
    weaponKey,
    name,
    gameVersion,
    status: 'ACTIVE',
    description: null,
    pricePoints: 0,
    pointsEnabled: false,
    pricePCash: null,
    viewerPCash: 0,
    availableFrom: null,
    availableUntil: null,
    creatorName: 'Valve',
    creatorUrl: null,
    sourceUrl: '',
    licenseName: '',
    licenseUrl: null,
    attributionText: '',
    viewModelPath:
      gameVersion === 'cs13' ? stockStickerModelPath(weaponKey, gameVersion) : `v_${model}.mdl`,
    playerModelPath: `p_${model}.mdl`,
    worldModelPath: `w_${model}.mdl`,
    actionSoundPath: null,
    explosionSpritePath: null
  }
}
