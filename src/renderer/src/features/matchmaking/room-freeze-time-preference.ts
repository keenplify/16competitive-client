import type { RoomModeChoice } from './winter-ffa-label'

/**
 * The freeze time a room owner last chose, remembered on this device for
 * that account so their next room starts with it. The server still validates.
 */
const key = (playerId: string): string => `16competitive.custom-room.freeze-time.${playerId}`

export function savedFreezeTime(playerId: string | null | undefined): number | null {
  if (!playerId) return null
  try {
    const raw = localStorage.getItem(key(playerId))
    const value = raw === null ? NaN : Number(raw)
    return raw !== '' && Number.isInteger(value) && value >= 0 && value <= 20 ? value : null
  } catch {
    return null
  }
}

export function rememberFreezeTime(
  playerId: string | null | undefined,
  seconds: number | null
): void {
  if (!playerId) return
  try {
    if (seconds === null) localStorage.removeItem(key(playerId))
    else localStorage.setItem(key(playerId), String(seconds))
  } catch {
    // Storage can be unavailable; the room keeps the chosen value either way.
  }
}

/**
 * The other room settings an owner last saved, remembered the same way. The password is
 * never kept, and neither are the bet, a bot difficulty change or Classic Mode: the owner
 * turns Classic Mode on for each room that needs it.
 */
export interface RememberedRoomSettings {
  mode?: RoomModeChoice
  name?: string
  mapId?: string
  technicalTimeouts?: boolean
  fadeToBlack?: boolean
  disableBreaks?: boolean
  /** Kept only once the owner has changed it, so the community's default applies until then. */
  knifeRound?: boolean
  friendlyFire?: boolean
  /** null means the default amount. */
  startingMoney?: number | null
  /** null means the mode and map default. */
  roundTimeMinutes?: number | null
}

const settingsKey = (playerId: string): string => `16competitive.custom-room.settings.${playerId}`

export function savedRoomSettings(playerId: string | null | undefined): RememberedRoomSettings {
  if (!playerId) return {}
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(settingsKey(playerId)) ?? 'null')
    if (!raw || typeof raw !== 'object') return {}
    const value = raw as Record<string, unknown>
    const money = value.startingMoney
    const round = value.roundTimeMinutes
    // Stored text can be edited by hand, so every field is checked again before use.
    // A saved MR12 choice predates its retirement and becomes the mode's plain room.
    if (value.mode === 'unrated_mr12' || value.mode === 'cs13_3v3_mr12')
      value.mode = value.mode.slice(0, -'_mr12'.length)
    return {
      ...(value.mode === 'unrated' ||
      value.mode === '2v2' ||
      value.mode === 'cs13_3v3' ||
      value.mode === 'unrated_race30' ||
      value.mode === 'cs13_3v3_race30' ||
      value.mode === 'cs13_3v3_race5' ||
      value.mode === 'ffa' ||
      value.mode === 'winter_ffa' ||
      value.mode === 'arena'
        ? { mode: value.mode }
        : {}),
      ...(typeof value.name === 'string' && value.name.trim().length >= 3 && value.name.length <= 48
        ? { name: value.name }
        : {}),
      ...(typeof value.mapId === 'string' && /^[a-z0-9_]{1,64}$/.test(value.mapId)
        ? { mapId: value.mapId }
        : {}),
      ...(typeof value.technicalTimeouts === 'boolean'
        ? { technicalTimeouts: value.technicalTimeouts }
        : {}),
      ...(typeof value.fadeToBlack === 'boolean' ? { fadeToBlack: value.fadeToBlack } : {}),
      ...(typeof value.disableBreaks === 'boolean' ? { disableBreaks: value.disableBreaks } : {}),
      ...(typeof value.knifeRound === 'boolean' ? { knifeRound: value.knifeRound } : {}),
      ...(typeof value.friendlyFire === 'boolean' ? { friendlyFire: value.friendlyFire } : {}),
      ...(money === null ||
      (typeof money === 'number' && Number.isInteger(money) && money >= 800 && money <= 16000)
        ? { startingMoney: money }
        : {}),
      ...(round === null ||
      (typeof round === 'number' &&
        round >= 0.1 &&
        round <= 60 &&
        Number.isInteger(Math.round(round * 1e8) / 1e6))
        ? { roundTimeMinutes: round }
        : {})
    }
  } catch {
    return {}
  }
}

export function rememberRoomSettings(
  playerId: string | null | undefined,
  settings: RememberedRoomSettings
): void {
  if (!playerId) return
  try {
    // Settings a mode does not have are left out, so they keep their last saved value.
    localStorage.setItem(
      settingsKey(playerId),
      JSON.stringify({ ...savedRoomSettings(playerId), ...settings })
    )
  } catch {
    // Storage can be unavailable; the room keeps the chosen values either way.
  }
}
