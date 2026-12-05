import {
  STOCK_STICKER_MODELS,
  STOCK_STICKER_SOURCES,
  stockStickerModelPath
} from '../shared/stock-sticker-models'
import { requestArrayBuffer } from './browser-session'

const sources = new Map(Object.entries(STOCK_STICKER_SOURCES))
const filenames = new Map(
  Object.entries(STOCK_STICKER_MODELS).map(([key, model]) => [
    'v_' + model.model + '.mdl',
    stockStickerModelPath(key)
  ])
)
const pending = new Map<string, Promise<ArrayBuffer>>()

/** Resolve the stock filename used by Loadout to its versioned, authenticated server asset. */
export function readWebStockModel(normalized: string): Promise<ArrayBuffer> | undefined {
  const path = filenames.get(normalized.toLowerCase()) ?? 'models/' + normalized
  const expected = sources.get(path)
  if (!expected) return
  let result = pending.get(path)
  if (!result) {
    result = requestArrayBuffer('/skins/assets/file?path=' + encodeURIComponent(path), {
      authenticated: true
    })
      .then(async (bytes) => {
        if (!bytes.byteLength || bytes.byteLength > 16 * 1024 * 1024)
          throw new Error('STICKER_MODEL_UNSUPPORTED')
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
        if (Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('') !== expected)
          throw new Error('STICKER_MODEL_UNSUPPORTED')
        return bytes
      })
      .finally(() => pending.delete(path))
    pending.set(path, result)
  }
  return result.then((bytes) => bytes.slice(0))
}
