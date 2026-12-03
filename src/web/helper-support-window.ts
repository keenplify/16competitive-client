// Package versions encode the release day as YYYY.MDD.revision or YYYY.MMDD.revision.
// Include the whole anniversary day and clamp it for shorter months.
export function withinHelperSupportWindow(version: unknown, now = Date.now()): version is string {
  if (typeof version !== 'string') return false
  const parts = /^(\d{4})\.(\d{1,2})(\d{2})\.\d+$/.exec(version)
  if (!parts) return false
  const [, year, month, day] = parts.map(Number)
  const released = new Date(Date.UTC(year, month - 1, day))
  if (released.getUTCMonth() !== month - 1 || released.getUTCDate() !== day) return false
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const expires = Date.UTC(year, month, Math.min(lastDay, day) + 1)
  // Releases are numbered in the publisher's local timezone.
  return now >= released.getTime() - 86_400_000 && now < expires
}
