// A CS 1.6 match server precaches files that exist only for the service or for
// that match: skins, player models, head-tag name sprites, ping markers. A
// recording names them in its resource list, and GoldSrc refuses to play it
// ("Cannot continue without model") when one is missing, which is the case for
// anyone who did not play the match with those cosmetics.

const PREFIXES = ['models/16competitive/', 'sprites/16competitive/', 'sound/16competitive/']
const KEY = /^(?:models|sprites|sound)\/16competitive\/[A-Za-z0-9_/-]{1,40}\.(?:mdl|spr|wav)/
/** GoldSrc limits a resource path to 63 characters. */
const MAX_KEY = 63

/** How many bytes a chunked scan must repeat so a path split across chunks is still found. */
export const CUSTOM_FILE_SCAN_OVERLAP = MAX_KEY + 1

/**
 * The service's own game files named in a piece of a GoldSrc demo. The
 * resource list is written as a bit stream, so a path can start at any bit;
 * all eight alignments are searched. Only letters, digits, `_`, `-` and `/`
 * qualify, so a path can never leave its folder.
 */
export function demoCustomFileKeys(bytes: Uint8Array): string[] {
  const found = new Set<string>()
  const shifted = Buffer.alloc(bytes.length)
  for (let shift = 0; shift < 8; shift++) {
    let view: Buffer
    if (shift === 0) view = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    else {
      for (let index = 0; index < bytes.length; index++)
        shifted[index] = ((bytes[index] >> shift) | ((bytes[index + 1] ?? 0) << (8 - shift))) & 0xff
      view = shifted
    }
    for (const text of PREFIXES) {
      const prefix = Buffer.from(text, 'latin1')
      for (let at = view.indexOf(prefix); at !== -1; at = view.indexOf(prefix, at + 1)) {
        const key = view.toString('latin1', at, at + MAX_KEY).match(KEY)?.[0]
        if (key && !key.includes('//')) found.add(key)
      }
    }
  }
  return [...found].sort()
}

const MAGIC: Record<string, string[]> = { mdl: ['IDST', 'IDSQ'], spr: ['IDSP'], wav: ['RIFF'] }

/** True when the bytes are the kind of game file the path's extension says. */
export function isCustomGameFile(key: string, bytes: Uint8Array): boolean {
  const magic = MAGIC[key.slice(key.lastIndexOf('.') + 1)]
  return (
    !!magic && bytes.length > 42 && magic.includes(String.fromCharCode(...bytes.subarray(0, 4)))
  )
}

/**
 * The start of the SHA-256 a content-addressed path promises (its 16-digit
 * folder, as in `models/16competitive/ak47/0e4d67c369bf2fd6/v.mdl`), or null
 * for a path without one.
 */
export function customFileHashPrefix(key: string): string | null {
  return key.match(/\/([a-f0-9]{16})\/[^/]+$/)?.[1] ?? null
}
