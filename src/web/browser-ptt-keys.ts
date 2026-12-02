import { parseVoicePttKeys } from '../shared/voice-ptt-keys'

export const PTT_KEYS_KEY = '16competitive.web.ptt-keys'
export function getPttKeys(): [string, string] {
  try {
    return parseVoicePttKeys(JSON.parse(localStorage.getItem(PTT_KEYS_KEY) ?? 'null'))
  } catch {
    return ['K', 'V']
  }
}
