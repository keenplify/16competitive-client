import type { ModelData } from '../../libs/web-hlmv/lib/modelDataParser'
import type { MultiArrayView } from '../../libs/web-hlmv/lib/multiArrayView'
import { lobbyAnimationSource } from './lobby-animation-source'

/**
 * Gives a custom character the donor's lobby sequences while keeping its own meshes,
 * textures and bone names. Returns null when the rigs do not match, so callers keep
 * the model's own animation. Rest positions come from the donor, as in the lobby scene.
 */
export const retargetLobbyAnimation = (
  player: ModelData,
  donor: ModelData,
  weaponKey: string
): ModelData | null => {
  const source = lobbyAnimationSource(player, donor, weaponKey)
  if (!source) return null
  const { boneIndices } = source
  const playerIndexByDonor = new Map(boneIndices.map((donorIndex, index) => [donorIndex, index]))
  const animValues = {
    get: (sequence: number, bone: number, ...rest: number[]) =>
      donor.animValues.get(sequence, boneIndices[bone], ...rest)
  } as unknown as MultiArrayView<number>

  return {
    ...player,
    bones: player.bones.map((bone, index) => ({
      ...donor.bones[boneIndices[index]],
      name: bone.name,
      parent: bone.parent
    })),
    sequences: donor.sequences.map((sequence) => ({
      ...sequence,
      motionBone: playerIndexByDonor.get(sequence.motionBone) ?? 0
    })),
    animations: donor.animations.map((bones) => boneIndices.map((index) => bones[index])),
    animValues
  }
}
