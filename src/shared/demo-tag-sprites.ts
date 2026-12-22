// A CS 1.6 match server gives every player a head-tag name sprite that exists
// only for that match's players. A recording names these files in its resource
// list, and GoldSrc refuses to play it ("Cannot continue without model") when
// one is missing, which is the case for anyone who did not play the match.

const PREFIX = 'sprites/16competitive/tag/v1/'
const KEY = /^sprites\/16competitive\/tag\/v1\/(?:names\/)?[A-Za-z0-9_]{1,24}\.spr/
/** GoldSrc limits a resource path to 63 characters. */
const MAX_KEY = 63

/** How many bytes a chunked scan must repeat so a path split across chunks is still found. */
export const TAG_SPRITE_SCAN_OVERLAP = MAX_KEY + 1

/**
 * The head-tag sprite paths named in a piece of a GoldSrc demo. The resource
 * list is written as a bit stream, so a path can start at any bit; all eight
 * alignments are searched.
 */
export function demoTagSpriteKeys(bytes: Uint8Array): string[] {
  const found = new Set<string>()
  const prefix = Buffer.from(PREFIX, 'latin1')
  const shifted = Buffer.alloc(bytes.length)
  for (let shift = 0; shift < 8; shift++) {
    let view: Buffer
    if (shift === 0) view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    else {
      for (let index = 0; index < bytes.length; index++)
        shifted[index] = ((bytes[index] >> shift) | ((bytes[index + 1] ?? 0) << (8 - shift))) & 0xff
      view = shifted
    }
    for (let at = view.indexOf(prefix); at !== -1; at = view.indexOf(prefix, at + 1)) {
      const key = view.toString('latin1', at, at + MAX_KEY).match(KEY)?.[0]
      if (key) found.add(key)
    }
  }
  return [...found].sort()
}

/** True when the bytes are a GoldSrc sprite. */
export function isGoldSrcSprite(bytes: Uint8Array): boolean {
  return bytes.length > 42 && String.fromCharCode(...bytes.subarray(0, 4)) === 'IDSP'
}
