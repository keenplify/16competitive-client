// GoldSrc keynum values from the engine's keydefs.h.
const SPECIAL_KEYS: Record<string, number> = {
  SPACE: 32,
  CTRL: 133,
  SHIFT: 134,
  ALT: 132,
  ENTER: 13,
  TAB: 9,
  ESCAPE: 27,
  BACKSPACE: 127,
  UPARROW: 128,
  DOWNARROW: 129,
  LEFTARROW: 130,
  RIGHTARROW: 131,
  INS: 147,
  DEL: 148,
  HOME: 151,
  END: 152,
  PGUP: 150,
  PGDN: 149,
  MOUSE1: 241,
  MOUSE2: 242,
  MOUSE3: 243,
  MOUSE4: 244,
  MOUSE5: 245
}

export const normalizeVoicePttKey = (value: unknown): string => {
  if (typeof value !== 'string') throw new Error('Choose a valid push-to-talk key.')
  const key = value.trim().toUpperCase()
  if (/^[A-Z0-9]$/.test(key) || /^F(?:[1-9]|1[0-2])$/.test(key) || Object.hasOwn(SPECIAL_KEYS, key))
    return key
  throw new Error('That key cannot be used for push-to-talk.')
}

export const goldSrcKeyCode = (key: string): number => {
  const normalized = normalizeVoicePttKey(key)
  if (normalized.length === 1) return normalized.toLowerCase().charCodeAt(0)
  if (normalized.startsWith('F')) return 134 + Number(normalized.slice(1))
  return SPECIAL_KEYS[normalized]
}

export function parseVoicePttKeys(value: unknown): [string, string] {
  if (!Array.isArray(value) || value.length !== 2) throw new Error('Choose two push-to-talk keys.')
  const team = normalizeVoicePttKey(value[0])
  const party = normalizeVoicePttKey(value[1])
  if (team === party) throw new Error('Team and Party talk need different push-to-talk keys.')
  return [team, party]
}
