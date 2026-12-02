export function nextClientRegistryKeys(output: string): string[] {
  const keys: string[] = []
  let currentKey: string | null = null
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (/^HKEY_(?:CURRENT_USER|LOCAL_MACHINE)\\/i.test(trimmed)) {
      currentKey = trimmed
    } else if (currentKey && /^DisplayName\s+REG_\w+\s+.*\bNextClient\b/i.test(trimmed)) {
      keys.push(currentKey)
    }
  }
  return [...new Set(keys)]
}

export function nextClientRegistryValue(output: string, name: string): string | null {
  for (const line of output.split(/\r?\n/)) {
    const match = /^\s*([^\s]+)\s+REG_\w+\s+(.+)$/i.exec(line)
    if (match?.[1].toLowerCase() === name.toLowerCase()) return match[2].trim()
  }
  return null
}
