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
