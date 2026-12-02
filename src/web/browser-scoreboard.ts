const key = '16competitive.web.custom-scoreboard'

export function readCustomScoreboard(): boolean | undefined {
  const stored = localStorage.getItem(key)
  if (stored === '1') return true
  if (stored === '0') return false
  return undefined
}

export function saveCustomScoreboard(enabled: boolean): void {
  localStorage.setItem(key, enabled ? '1' : '0')
}
