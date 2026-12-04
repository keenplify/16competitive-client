import {
  decodeCrosshairShareCode as decodeLibraryCode,
  encodeCrosshair as encodeLibraryCrosshair,
  type Crosshair,
  type CrosshairV1
} from 'csgo-sharecode'

/**
 * CS2 codes keep the gap in byte 14 and the outline mode in byte 15. csgo-sharecode
 * 7.0.0 reads and writes those two bytes the other way round, so a code copied from the
 * game came out with its gap as the outline and its outline as the gap. Everything else
 * in the library's layout is used as it is.
 */
const DICTIONARY = 'ABCDEFGHJKLMNOPQRSTUVWXYZabcdefhijkmnopqrstuvwxyz23456789'
const BASE = BigInt(DICTIONARY.length)
const PREFIX = 'CS'
const CHARACTERS = 44
const BYTES = 32
const GAP_BYTE = 14
const OUTLINE_BYTE = 15

function toBytes(code: string): number[] {
  let value = 0n
  for (const character of [...code.slice(PREFIX.length)].reverse())
    value = value * BASE + BigInt(DICTIONARY.indexOf(character))
  const hex = value.toString(16).padStart(BYTES * 2, '0')
  return Array.from({ length: BYTES }, (_, index) => parseInt(hex.slice(index * 2, index * 2 + 2), 16))
}

function toCode(bytes: readonly number[]): string {
  let value = BigInt(`0x${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')}`)
  let characters = ''
  for (let index = 0; index < CHARACTERS; index++) {
    characters += DICTIONARY[Number(value % BASE)]
    value /= BASE
  }
  return PREFIX + characters
}

const signed = (byte: number): number => (byte << 24) >> 24

export function decodeCrosshairShareCode(code: string): Crosshair {
  const decoded = decodeLibraryCode(code)
  if (decoded.format !== 'cs2-v1') return decoded
  const bytes = toBytes(code)
  return { ...decoded, gap: signed(bytes[GAP_BYTE]), outlineMode: bytes[OUTLINE_BYTE] }
}

export function encodeCrosshair(crosshair: Crosshair): string {
  const code = encodeLibraryCrosshair(crosshair)
  if (crosshair.format !== 'cs2-v1') return code
  const current: CrosshairV1 = crosshair
  const bytes = toBytes(code)
  bytes[GAP_BYTE] = Math.max(-128, Math.min(127, Math.round(current.gap))) & 0xff
  bytes[OUTLINE_BYTE] = Math.max(0, Math.min(2, Math.round(current.outlineMode)))
  bytes[0] = bytes.slice(1).reduce((sum, byte) => sum + byte, 0) & 0xff
  return toCode(bytes)
}
