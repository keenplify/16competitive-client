/** Bump cache revision whenever atlas layout, sampling, or pixel encoding changes. */
export const STICKER_CACHE_REVISION = 'native-detail-v5'
export const STICKER_TEXTURE_SCALE = 4
// Payload budget plus fixed headers for the maximum 32 texture records.
export const STICKER_TEXTURE_BYTE_LIMIT = 512 * 1024 * 1024 + 12 + 32 * 12

// Side-facing bevels take a strip of the projected art near the placement plane.
export const STICKER_BEVEL_MIN_FACING = -0.45
export const STICKER_BEVEL_DEPTH = 0.25
export const STICKER_FRONT_FACING = 0.15
export const STICKER_PROJECTION_DEPTH = 0.7

export function stickerDepthLimit(facing: number): number {
  if (facing < STICKER_BEVEL_MIN_FACING) return 0
  return facing < STICKER_FRONT_FACING ? STICKER_BEVEL_DEPTH : STICKER_PROJECTION_DEPTH
}
