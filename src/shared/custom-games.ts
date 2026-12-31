export const CUSTOM_GAME_CHANNELS = {
  list: 'custom-games:list',
  mine: 'custom-games:mine',
  create: 'custom-games:create',
  update: 'custom-games:update',
  join: 'custom-games:join',
  leave: 'custom-games:leave',
  start: 'custom-games:start',
  addBot: 'custom-games:add-bot',
  setTeamCapacity: 'custom-games:set-team-capacity',
  moveServer: 'custom-games:move-server',
  setBotDifficulty: 'custom-games:set-bot-difficulty',
  moveMember: 'custom-games:move-member',
  kick: 'custom-games:kick',
  chatHistory: 'custom-games:chat-history',
  chatSend: 'custom-games:chat-send'
} as const

export const SERVER_CUSTOM_GAME_MODES = [
  '2v2',
  '3v3',
  '5v5',
  'unrated',
  'legacy',
  'legacy_3v3',
  'cs13_3v3',
  'cs13_1v1',
  'ffa',
  'arena'
] as const
export type ServerCustomGameMode = (typeof SERVER_CUSTOM_GAME_MODES)[number]

export const isServerCustomGameMode = (value: unknown): value is ServerCustomGameMode =>
  SERVER_CUSTOM_GAME_MODES.some((mode) => mode === value)

export const HISTORICAL_CUSTOM_GAME_MODES = [
  'unrated',
  '2v2',
  'legacy',
  'legacy_3v3',
  'cs13_3v3',
  'cs13_1v1',
  'ffa',
  'arena'
] as const
export type CustomGameMode = (typeof HISTORICAL_CUSTOM_GAME_MODES)[number]
export const CUSTOM_GAME_MODES = HISTORICAL_CUSTOM_GAME_MODES.filter(
  (mode) => !['legacy', 'legacy_3v3', 'cs13_1v1'].includes(mode)
)

export const CUSTOM_GAME_MODE_LABELS: Record<CustomGameMode, string> = {
  unrated: 'Unranked',
  '2v2': '2v2',
  legacy: 'Legacy',
  legacy_3v3: 'Legacy 3v3',
  cs13_3v3: 'CS13',
  cs13_1v1: 'CS 1.3 1v1',
  ffa: 'FFA',
  arena: 'Arena'
}

/** Seats a host can open on one side; 2v2 maps have two spawn points a side. */
export const maxTeamCapacity = (mode: CustomGameMode): number => (mode === '2v2' ? 2 : 8)

/**
 * Modes the backend lists only for launchers that ask, because older launchers drop
 * their whole room list when a room has a mode they do not know.
 */
export const CUSTOM_GAMES_LIST_PATH = '/custom-games?modes=2v2'

export const isCustomGameMode = (value: unknown): value is CustomGameMode =>
  CUSTOM_GAME_MODES.some((mode) => mode === value)
export type CustomGameState = 'WAITING' | 'READY_CHECK' | 'LIVE' | 'FINISHED'

export const BOT_DIFFICULTIES = ['easy', 'normal', 'hard', 'expert'] as const
export type BotDifficulty = (typeof BOT_DIFFICULTIES)[number]
export const isBotDifficulty = (value: unknown): value is BotDifficulty =>
  BOT_DIFFICULTIES.some((difficulty) => difficulty === value)

export interface CustomGameMember {
  botDifficulty?: BotDifficulty
  id: string
  username: string
  mmr: number
  isBot: boolean
  team: 0 | 1 | 2
  /** Server-computed per-player bet share in PCash, or null without betting. */
  betSharePCash?: number | null
  /** Server verdict: the player's wallet covers their share. */
  betCovered?: boolean
}

export interface CustomGameRoom {
  defaultBotDifficulty?: BotDifficulty
  id: string
  ownerId: string
  name: string
  mode: CustomGameMode
  mapId: string
  startingMoney?: number
  roundTimeMinutes?: number | null
  /** mp_freezetime in whole seconds; null keeps the mode default. */
  freezeTimeSeconds?: number | null
  requirePguard?: boolean
  technicalTimeouts?: boolean
  /** mp_fadetoblack: a dead player sees a black screen until the next round. */
  fadeToBlack?: boolean
  disableBreaks?: boolean
  /** The match opens with a knife round; its winners start as Terrorists. Absent from older backends. */
  knifeRound?: boolean
  /** Everyone in the match sees stock models; /classic cannot turn it off there. CS 1.6 only. */
  classicMode?: boolean
  friendlyFire?: boolean
  halfRounds?: CustomHalfRounds
  /**
   * The format the room plays. Backends that know race to 5 send it, and report a
   * race to 5 room's halfRounds as 15 so launchers released before it keep working.
   */
  roundFormat?: CustomRoundFormat
  /** The host's community limits Legacy 1.3 rooms without a bet to race to 5. */
  noBetRaceToFive?: boolean
  state: CustomGameState
  maxPlayers: 18
  teamOneCapacity: number
  teamTwoCapacity: number
  hasPassword: boolean
  /** What each player bets, in local minor units, or null. The name dates from when a team split it. */
  betTeamStakeLocalMinor: number | null
  /** Server verdict: the viewer cannot join this room. */
  joinRestricted?: boolean
  joinRestriction?: 'community' | 'vip' | 'communityVip'
  communityName?: string | null
  matchId: string | null
  createdAt: string
  hostNodeId: string
  region: string
  hostApiUrl: string
  members: CustomGameMember[]
}

export interface CustomGameChatMessage {
  event?: 'member_joined' | 'member_left'
  id: string
  roomId: string
  sender: { id: string; username: string }
  message: string
  sentAt: string
}

const CHAT_MESSAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export const isCustomGameChatMessage = (value: unknown): value is CustomGameChatMessage => {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  if (typeof entry.sender !== 'object' || entry.sender === null) return false
  const sender = entry.sender as Record<string, unknown>
  return (
    (entry.event === undefined ||
      entry.event === 'member_joined' ||
      entry.event === 'member_left') &&
    typeof entry.id === 'string' &&
    CHAT_MESSAGE_ID.test(entry.id) &&
    typeof entry.roomId === 'string' &&
    CHAT_MESSAGE_ID.test(entry.roomId) &&
    typeof sender.id === 'string' &&
    typeof sender.username === 'string' &&
    typeof entry.message === 'string' &&
    entry.message.length > 0 &&
    entry.message.length <= 300 &&
    typeof entry.sentAt === 'string' &&
    Number.isFinite(Date.parse(entry.sentAt))
  )
}

export interface CustomGameSettings {
  botDifficulty?: BotDifficulty
  startingMoney?: number
  roundTimeMinutes?: number | null
  /** mp_freezetime in whole seconds; null keeps the mode default. */
  freezeTimeSeconds?: number | null
  requirePguard?: boolean
  technicalTimeouts?: boolean
  /** mp_fadetoblack: a dead player sees a black screen until the next round. */
  fadeToBlack?: boolean
  disableBreaks?: boolean
  knifeRound?: boolean
  /** Everyone in the match sees stock models; /classic cannot turn it off there. CS 1.6 only. */
  classicMode?: boolean
  friendlyFire?: boolean
  halfRounds?: SelectableHalfRounds
  /** The per-player bet in the owner's community currency; null or absent is no bet. */
  betTeamStakeLocalMinor?: number | null
  name: string
  mode: CustomGameMode
  mapId: string
  password?: string
}

export type CustomGameSettingsUpdate = Partial<Omit<CustomGameSettings, 'password'>> & {
  password?: string | null
  /** Local minor units of the per-player bet; null removes the bet. */
  betTeamStakeLocalMinor?: number | null
}

export interface CustomGamesApi {
  list(selectedNodeId?: string | null): Promise<{
    rooms: CustomGameRoom[]
    betting: import('./custom-game-bets').CustomGameBetting | null
  }>
  mine(hostApiUrl?: string): Promise<CustomGameRoom | null>
  create(settings: CustomGameSettings): Promise<CustomGameRoom>
  update(
    roomId: string,
    settings: CustomGameSettingsUpdate,
    hostApiUrl?: string
  ): Promise<CustomGameRoom>
  join(roomId: string, password?: string, hostApiUrl?: string): Promise<CustomGameRoom>
  leave(roomId: string, hostApiUrl?: string): Promise<CustomGameRoom | null>
  start(roomId: string, hostApiUrl?: string): Promise<CustomGameRoom>
  addBot(roomId: string, hostApiUrl?: string): Promise<CustomGameRoom>
  setTeamCapacity(
    roomId: string,
    team: 1 | 2,
    capacity: number,
    hostApiUrl?: string
  ): Promise<CustomGameRoom>
  setBotDifficulty(
    roomId: string,
    playerId: string,
    difficulty: BotDifficulty,
    hostApiUrl?: string
  ): Promise<CustomGameRoom>
  moveMember(
    roomId: string,
    playerId: string,
    team: 0 | 1 | 2,
    hostApiUrl?: string
  ): Promise<CustomGameRoom>
  moveServer(roomId: string, targetNodeId: string, hostApiUrl?: string): Promise<CustomGameRoom>
  kick(roomId: string, playerId: string, hostApiUrl?: string): Promise<CustomGameRoom | null>
  getChatHistory(roomId: string, hostApiUrl?: string): Promise<CustomGameChatMessage[]>
  sendChatMessage(
    roomId: string,
    message: string,
    hostApiUrl?: string
  ): Promise<CustomGameChatMessage>
}

/**
 * Custom team room format: 5 is Legacy 1.3 race to 5 (first to 5, no side switch,
 * no overtime); 15 is the plain room, which plays MR12 (first to 13,
 * with overtime) since 2026-12-21 and MR15 before, and 30 is race to 30 (switch when either team reaches 15 wins, first team
 * to 30 wins, no overtime). MR12 (12) was retired; a backend that has not been
 * updated yet may still report it, so received rooms accept it. 2v2 always plays MR8
 * (first to 9, with overtime), whatever this says.
 */
export type CustomHalfRounds = 5 | 12 | 15 | 30
export type SelectableHalfRounds = 5 | 15 | 30
export type CustomRoundFormat = 'mr8' | 'mr12' | 'race30' | 'race5'

export const isCustomHalfRounds = (value: unknown): value is CustomHalfRounds =>
  value === 5 || value === 12 || value === 15 || value === 30

export const isSelectableHalfRounds = (value: unknown): value is SelectableHalfRounds =>
  value === 5 || value === 15 || value === 30

export const isCustomRoundFormat = (value: unknown): value is CustomRoundFormat =>
  value === 'mr8' || value === 'mr12' || value === 'race30' || value === 'race5'

/** The format value a room plays, reading roundFormat when the backend sends it. */
export const roomHalfRoundsOf = (
  room: Pick<CustomGameRoom, 'halfRounds' | 'roundFormat'>
): CustomHalfRounds | undefined =>
  room.roundFormat === 'race5'
    ? 5
    : room.roundFormat === 'race30'
      ? 30
      : room.roundFormat === 'mr12'
        ? 15
        : room.halfRounds
