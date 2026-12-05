// Artwork is content-addressed. Keep the material bound to the verified PNG bytes.
export function stickerFinish(bytes: Uint8Array): string | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const prefix = '16c-finish\0'
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = view.getUint32(at)
    if (length > bytes.length - at - 12) return
    if (view.getUint32(at + 4) === 0x74455874 && length <= 2400) {
      const value = new TextDecoder().decode(bytes.subarray(at + 8, at + 8 + length))
      if (value.startsWith(prefix)) {
        const material = value.slice(prefix.length)
        const bands = material.split('|')
        if (
          (bands.length === 1 || bands.length === 4) &&
          bands.every((p) => /^[fh]:[0-9a-f]{144}:[0-9a-f]{288}:(?:[0-9a-f]{96})?$/.test(p))
        )
          return material
      }
    }
    at += length + 12
  }
  return undefined
}
