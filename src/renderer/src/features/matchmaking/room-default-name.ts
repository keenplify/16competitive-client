type NameKey = 'customGames.defaultName' | 'customGames.defaultNameS'
type Translate = (key: NameKey, params: { username: string }) => string

const MAX_LENGTH = 48
// The fixed default before rooms were named after their owner. Room settings stored it
// with the other settings, so a stored one is not a name the owner chose.
const OLD_DEFAULTS = new Set([
  'Custom Game',
  'Своя игра',
  'เกมกำหนดเอง',
  'Game Kustom',
  'कस्टम गेम',
  'Jogo personalizado',
  'カスタムゲーム',
  'Partida personalizada'
])

/** "kuya's room", or "boss' room" for a name ending in s. */
export function defaultRoomName(username: string, t: Translate): string {
  const build = (name: string): string =>
    t(/s$/i.test(username) ? 'customGames.defaultNameS' : 'customGames.defaultName', {
      username: name
    })
  const overflow = build(username).length - MAX_LENGTH
  return overflow > 0 ? build(username.slice(0, -overflow)) : build(username)
}

/** The name to start a new room with: the owner's last own name, else the default. */
export function initialRoomName(saved: string | undefined, fallback: string): string {
  return saved && !OLD_DEFAULTS.has(saved) ? saved : fallback
}

/** What to remember; the default is not stored, so it follows a username change. */
export function roomNameToRemember(name: string, fallback: string): string | undefined {
  return name === fallback ? undefined : name
}
