import { requestHelperDevice } from './anticheat/helper-process'
import { parseDeviceStatus } from './anticheat/hardware-fingerprint'
import { LOCAL_DEVELOPMENT } from './config'
import { app } from 'electron'
import { loadCustomGameList, registeredRoomOrigin } from '../shared/custom-game-list'
import { join } from 'node:path'
import { LegacyGameService } from './game/legacy-game-service'
import { getSessionToken } from './auth'
import { getMatchmakingNodes, resolvePreferredMatchmakingApiUrl } from './matchmaking-regions'
import type {
  CustomGameMember,
  CustomGameChatMessage,
  CustomGameRoom,
  CustomGameSettings,
  CustomGameSettingsUpdate
} from '../shared/custom-games'
import {
  isBotDifficulty,
  isCustomGameChatMessage,
  CUSTOM_GAMES_LIST_PATH,
  isCustomGameMode,
  isCustomHalfRounds,
  isCustomRoundFormat,
  isSelectableHalfRounds
} from '../shared/custom-games'
import { parseCustomGameBetting } from '../shared/custom-game-bets'
import type { CustomGameListResponse } from '../shared/custom-game-list'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const MAP_PATTERN = /^[a-z0-9_]{1,64}$/

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isMember = (value: unknown): value is CustomGameMember =>
  isObject(value) &&
  typeof value.id === 'string' &&
  typeof value.username === 'string' &&
  typeof value.mmr === 'number' &&
  typeof value.isBot === 'boolean' &&
  (value.team === 0 || value.team === 1 || value.team === 2) &&
  (value.betSharePCash === undefined ||
    value.betSharePCash === null ||
    (Number.isSafeInteger(value.betSharePCash) &&
      Number(value.betSharePCash) >= 1 &&
      Number(value.betSharePCash) <= 1_000_000)) &&
  (value.betCovered === undefined || typeof value.betCovered === 'boolean')

const isFreezeTime = (value: unknown): value is number | null =>
  value === null || (Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 20)

const isRoundTime = (value: unknown): value is number | null =>
  value === null ||
  (typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0.1 &&
    value <= 60 &&
    Math.abs(Math.round(value * 100) - value * 100) <= 1e-8)

const isRoom = (value: unknown): value is CustomGameRoom =>
  isObject(value) &&
  typeof value.id === 'string' &&
  UUID_PATTERN.test(value.id) &&
  typeof value.ownerId === 'string' &&
  typeof value.name === 'string' &&
  isCustomGameMode(value.mode) &&
  typeof value.mapId === 'string' &&
  MAP_PATTERN.test(value.mapId) &&
  ['WAITING', 'READY_CHECK', 'LIVE', 'FINISHED'].includes(String(value.state)) &&
  (value.startingMoney === undefined ||
    (Number.isInteger(value.startingMoney) &&
      Number(value.startingMoney) >= 800 &&
      Number(value.startingMoney) <= 16000)) &&
  (value.roundTimeMinutes === undefined || isRoundTime(value.roundTimeMinutes)) &&
  (value.freezeTimeSeconds === undefined || isFreezeTime(value.freezeTimeSeconds)) &&
  (value.requirePguard === undefined || typeof value.requirePguard === 'boolean') &&
  (value.technicalTimeouts === undefined || typeof value.technicalTimeouts === 'boolean') &&
  (value.fadeToBlack === undefined || typeof value.fadeToBlack === 'boolean') &&
  (value.disableBreaks === undefined || typeof value.disableBreaks === 'boolean') &&
  (value.knifeRound === undefined || typeof value.knifeRound === 'boolean') &&
  (value.classicMode === undefined || typeof value.classicMode === 'boolean') &&
  (value.friendlyFire === undefined || typeof value.friendlyFire === 'boolean') &&
  (value.halfRounds === undefined || isCustomHalfRounds(value.halfRounds)) &&
  (value.roundFormat === undefined || isCustomRoundFormat(value.roundFormat)) &&
  (value.noBetRaceToFive === undefined || typeof value.noBetRaceToFive === 'boolean') &&
  value.maxPlayers === 18 &&
  Number.isInteger(value.teamOneCapacity) &&
  Number(value.teamOneCapacity) >= 1 &&
  Number(value.teamOneCapacity) <= 8 &&
  Number.isInteger(value.teamTwoCapacity) &&
  Number(value.teamTwoCapacity) >= 1 &&
  Number(value.teamTwoCapacity) <= 8 &&
  typeof value.hasPassword === 'boolean' &&
  (value.joinRestricted === undefined || typeof value.joinRestricted === 'boolean') &&
  (value.joinRestriction === undefined ||
    ['community', 'vip', 'communityVip'].includes(String(value.joinRestriction))) &&
  (value.communityName === undefined ||
    value.communityName === null ||
    typeof value.communityName === 'string') &&
  (value.betTeamStakeLocalMinor === undefined ||
    value.betTeamStakeLocalMinor === null ||
    (Number.isSafeInteger(value.betTeamStakeLocalMinor) &&
      Number(value.betTeamStakeLocalMinor) >= 1 &&
      Number(value.betTeamStakeLocalMinor) <= 100_000_000)) &&
  (value.matchId === null || typeof value.matchId === 'string') &&
  typeof value.createdAt === 'string' &&
  typeof value.hostNodeId === 'string' &&
  typeof value.region === 'string' &&
  typeof value.hostApiUrl === 'string' &&
  Array.isArray(value.members) &&
  value.members.length <= 18 &&
  value.members.every(isMember)

const validatePassword = (value: unknown, nullable = false): string | null | undefined => {
  if (value === undefined) return undefined
  if (nullable && value === null) return null
  if (typeof value !== 'string') throw new Error('Invalid room password')
  if (value.length > 0 && (value.length < 4 || value.length > 64)) {
    throw new Error('Password must be 4–64 characters')
  }
  return value
}

const validateSettings = (value: unknown): CustomGameSettings => {
  if (!isObject(value)) throw new Error('Invalid custom game settings')
  const { name: rawName, mode, mapId } = value
  if (typeof rawName !== 'string') throw new Error('Invalid room name')
  const name = rawName.trim()
  if (name.length < 3 || name.length > 48) throw new Error('Room name must be 3–48 characters')
  if (!isCustomGameMode(mode)) throw new Error('Invalid custom game mode')
  if (typeof mapId !== 'string' || !MAP_PATTERN.test(mapId)) throw new Error('Invalid map')
  const password = validatePassword(value.password) as string | undefined
  const botDifficulty = value.botDifficulty
  if (botDifficulty !== undefined && !isBotDifficulty(botDifficulty)) throw new Error('Invalid bot difficulty')
  const halfRounds = value.halfRounds
  if (halfRounds !== undefined && !isSelectableHalfRounds(halfRounds))
    throw new Error('Invalid round format')
  if (value.requirePguard !== undefined && typeof value.requirePguard !== 'boolean') throw new Error('Invalid pGuard setting')
  const technicalTimeouts = value.technicalTimeouts
  if (technicalTimeouts !== undefined && typeof technicalTimeouts !== 'boolean') throw new Error('Invalid technical timeout setting')
  const fadeToBlack = value.fadeToBlack
  if (fadeToBlack !== undefined && typeof fadeToBlack !== 'boolean') throw new Error('Invalid fade to black setting')
  const disableBreaks = value.disableBreaks
  if (disableBreaks !== undefined && typeof disableBreaks !== 'boolean') throw new Error('Invalid disable breaks setting')
  const knifeRound = value.knifeRound
  if (knifeRound !== undefined && typeof knifeRound !== 'boolean') throw new Error('Invalid knife round setting')
  const classicMode = value.classicMode
  if (classicMode !== undefined && typeof classicMode !== 'boolean')
    throw new Error('Invalid Classic Mode setting')
  const friendlyFire = value.friendlyFire
  if (friendlyFire !== undefined && typeof friendlyFire !== 'boolean')
    throw new Error('Invalid friendly fire setting')
  const startingMoney = value.startingMoney
  if (
    startingMoney !== undefined &&
    (!Number.isInteger(startingMoney) ||
      Number(startingMoney) < 800 ||
      Number(startingMoney) > 16000)
  )
    throw new Error('Invalid starting money')
  const roundTimeMinutes = value.roundTimeMinutes
  if (roundTimeMinutes !== undefined && !isRoundTime(roundTimeMinutes))
    throw new Error('Invalid round time')
  const freezeTimeSeconds = value.freezeTimeSeconds
  if (freezeTimeSeconds !== undefined && !isFreezeTime(freezeTimeSeconds))
    throw new Error('Invalid freeze time')
  const betStake = value.betTeamStakeLocalMinor
  if (
    betStake !== undefined &&
    betStake !== null &&
    (!Number.isSafeInteger(betStake) || Number(betStake) < 1 || Number(betStake) > 100_000_000)
  )
    throw new Error('Invalid per-player bet')
  return {
    ...(betStake === undefined || betStake === null
      ? {}
      : { betTeamStakeLocalMinor: Number(betStake) }),
    ...(roundTimeMinutes === undefined ? {} : { roundTimeMinutes }),
    ...(freezeTimeSeconds === undefined ? {} : { freezeTimeSeconds }),
    ...(value.requirePguard === true ? { requirePguard: true } : {}),
    ...(technicalTimeouts === undefined ? {} : { technicalTimeouts }),
    ...(fadeToBlack === undefined ? {} : { fadeToBlack }),
    ...(disableBreaks === undefined ? {} : { disableBreaks }),
    ...(knifeRound === undefined ? {} : { knifeRound }),
    ...(classicMode === undefined ? {} : { classicMode }),
    ...(friendlyFire === undefined ? {} : { friendlyFire }),
    ...(halfRounds === undefined ? {} : { halfRounds }),
    ...(botDifficulty === undefined ? {} : { botDifficulty }),
    name,
    mode,
    mapId,
    ...(password === undefined ? {} : { password }),
    ...(startingMoney === undefined ? {} : { startingMoney: Number(startingMoney) })
  }
}

const validateSettingsUpdate = (value: unknown): CustomGameSettingsUpdate => {
  if (!isObject(value)) throw new Error('Invalid custom game settings')
  const update: CustomGameSettingsUpdate = {}
  if (value.requirePguard !== undefined) {
    if (typeof value.requirePguard !== 'boolean') throw new Error('Invalid pGuard setting')
    update.requirePguard = value.requirePguard
  }
  if (value.halfRounds !== undefined) {
    if (!isSelectableHalfRounds(value.halfRounds)) throw new Error('Invalid round format')
    update.halfRounds = value.halfRounds
  }
  if (value.roundTimeMinutes !== undefined) {
    if (!isRoundTime(value.roundTimeMinutes)) throw new Error('Invalid round time')
    update.roundTimeMinutes = value.roundTimeMinutes
  }
  if (value.freezeTimeSeconds !== undefined) {
    if (!isFreezeTime(value.freezeTimeSeconds)) throw new Error('Invalid freeze time')
    update.freezeTimeSeconds = value.freezeTimeSeconds
  }
  if (value.technicalTimeouts !== undefined) {
    if (typeof value.technicalTimeouts !== 'boolean') throw new Error('Invalid technical timeout setting')
    update.technicalTimeouts = value.technicalTimeouts
  }
  if (value.fadeToBlack !== undefined) {
    if (typeof value.fadeToBlack !== 'boolean') throw new Error('Invalid fade to black setting')
    update.fadeToBlack = value.fadeToBlack
  }
  if (value.disableBreaks !== undefined) {
    if (typeof value.disableBreaks !== 'boolean') throw new Error('Invalid disable breaks setting')
    update.disableBreaks = value.disableBreaks
  }
  if (value.knifeRound !== undefined) {
    if (typeof value.knifeRound !== 'boolean') throw new Error('Invalid knife round setting')
    update.knifeRound = value.knifeRound
  }
  if (value.classicMode !== undefined) {
    if (typeof value.classicMode !== 'boolean') throw new Error('Invalid Classic Mode setting')
    update.classicMode = value.classicMode
  }
  if (value.botDifficulty !== undefined) {
    if (!isBotDifficulty(value.botDifficulty)) throw new Error('Invalid bot difficulty')
    update.botDifficulty = value.botDifficulty
  }
  if (value.friendlyFire !== undefined) {
    if (typeof value.friendlyFire !== 'boolean') throw new Error('Invalid friendly fire setting')
    update.friendlyFire = value.friendlyFire
  }
  if (value.name !== undefined) {
    if (typeof value.name !== 'string') throw new Error('Invalid room name')
    const name = value.name.trim()
    if (name.length < 3 || name.length > 48) throw new Error('Room name must be 3–48 characters')
    update.name = name
  }
  if (value.mode !== undefined) {
    if (!isCustomGameMode(value.mode)) throw new Error('Invalid custom game mode')
    update.mode = value.mode
  }
  if (value.mapId !== undefined) {
    if (typeof value.mapId !== 'string' || !MAP_PATTERN.test(value.mapId))
      throw new Error('Invalid map')
    update.mapId = value.mapId
  }
  if (value.startingMoney !== undefined) {
    if (
      !Number.isInteger(value.startingMoney) ||
      Number(value.startingMoney) < 800 ||
      Number(value.startingMoney) > 16000
    )
      throw new Error('Invalid starting money')
    update.startingMoney = Number(value.startingMoney)
  }
  const password = validatePassword(value.password, true)
  if (password !== undefined) update.password = password
  const betStake = value.betTeamStakeLocalMinor
  if (betStake !== undefined) {
    if (
      betStake !== null &&
      (!Number.isSafeInteger(betStake) || Number(betStake) < 1 || Number(betStake) > 100_000_000)
    )
      throw new Error('Invalid per-player bet')
    update.betTeamStakeLocalMinor = betStake === null ? null : Number(betStake)
  }
  return update
}

const allowedApiUrl = async (requested?: string): Promise<string> => {
  if (!requested) return resolvePreferredMatchmakingApiUrl()
  return registeredRoomOrigin(await getMatchmakingNodes(false), requested)
}

const request = async (
  path: string,
  init: RequestInit = {},
  requestedApiUrl?: string
): Promise<unknown> => {
  const apiUrl = await allowedApiUrl(requestedApiUrl)
  return requestAtApiUrl(apiUrl, path, init)
}

const requestAtApiUrl = async (
  apiUrl: string,
  path: string,
  init: RequestInit = {},
  retryPguard = true
): Promise<unknown> => {
  const token = getSessionToken()
  if (!token) throw new Error('Sign in before managing a custom game')
  // Machine-local readiness only; never send installation paths to the backend.
  const needsInstallation =
    path === '/custom-games/mine' ||
    (init.method === 'POST' &&
      (path === '/custom-games' || path.endsWith('/join') || path.endsWith('/start'))) ||
    (init.method === 'PATCH' && /^\/custom-games\/[^/]+$/.test(path))
  const profile = needsInstallation
    ? await new LegacyGameService({
        settingsPath: join(app.getPath('userData'), 'cs13-installation.json'),
        platform: process.platform,
        chooseFolder: async () => null,
        isBusy: () => false,
        launch: async () => {}
      }).get()
    : null
  if (((path === '/custom-games' && init.method === 'POST') || (init.method === 'PATCH' && /^\/custom-games\/[^/]+$/.test(path))) && typeof init.body === 'string' && JSON.parse(init.body).requirePguard === true) {
    const info = await fetch(apiUrl + '/auth/anti-cheat/pguard/protocol', { signal: AbortSignal.timeout(5000), redirect: 'error' })
    if (!info.ok || (await info.json()).protocol !== 1) throw new Error('PGUARD_UNAVAILABLE')
  }
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      'x-cs13-installed': profile?.ok && profile.value.installation ? 'true' : 'false',
      ...(init.body ? { 'content-type': 'application/json' } : {})
    },
    signal: AbortSignal.timeout(10_000)
  })
  const body: unknown = await response.json().catch(() => null)
  if (retryPguard && response.status === 403 && isObject(body) && body.error === 'PGUARD_REQUIRED') {
    const device = parseDeviceStatus(await requestHelperDevice({ apiUrl, allowInsecureLocal: LOCAL_DEVELOPMENT }))
    if (device.banned || getSessionToken() !== token) throw new Error('PGUARD_REQUIRED')
    const ready = await fetch(apiUrl + '/auth/anti-cheat/pguard/lobby', {
      method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ protocol: 1 }), signal: AbortSignal.timeout(5000), redirect: 'error'
    })
    if (!ready.ok || getSessionToken() !== token) throw new Error('PGUARD_REQUIRED')
    return requestAtApiUrl(apiUrl, path, init, false)
  }
  if (!response.ok) {
    throw new Error(
      isObject(body) && typeof body.message === 'string'
        ? body.message
        : `Custom game request failed (${response.status})`
    )
  }
  return body
}

const roomFrom = (body: unknown, nullable = false): CustomGameRoom | null => {
  if (!isObject(body) || !(isRoom(body.room) || (nullable && body.room === null))) {
    throw new Error('The custom game server returned an invalid room')
  }
  return body.room as CustomGameRoom | null
}

const roomsFrom = (body: unknown): CustomGameListResponse => {
  if (!isObject(body) || !Array.isArray(body.rooms) || !body.rooms.every(isRoom)) {
    throw new Error('The custom game server returned an invalid room list')
  }
  return {
    rooms: body.rooms.map((room) => ({
      ...room,
      betTeamStakeLocalMinor: room.betTeamStakeLocalMinor ?? null
    })),
    betting: parseCustomGameBetting(body.betting === undefined ? null : body.betting)
  }
}

export const listCustomGames = async (
  selectedNodeId?: unknown
): Promise<CustomGameListResponse> => {
  if (
    selectedNodeId !== undefined &&
    selectedNodeId !== null &&
    typeof selectedNodeId !== 'string'
  ) {
    throw new Error('Invalid custom game server')
  }

  const nodes = await getMatchmakingNodes()
  return loadCustomGameList(
    nodes,
    typeof selectedNodeId === 'string' ? selectedNodeId : null,
    async (node) => {
      const apiUrl = new URL(node.publicApiUrl).origin
      return roomsFrom(await requestAtApiUrl(apiUrl, CUSTOM_GAMES_LIST_PATH))
    }
  )
}

export const getMyCustomGame = async (hostApiUrl?: unknown): Promise<CustomGameRoom | null> =>
  roomFrom(
    await request(
      '/custom-games/mine',
      {},
      typeof hostApiUrl === 'string' ? hostApiUrl : undefined
    ),
    true
  )

export const createCustomGame = async (settings: unknown): Promise<CustomGameRoom> =>
  roomFrom(
    await request('/custom-games', {
      method: 'POST',
      body: JSON.stringify(validateSettings(settings))
    })
  )!

export const updateCustomGame = async (
  roomId: unknown,
  settings: unknown,
  hostApiUrl?: unknown
): Promise<CustomGameRoom> => {
  if (typeof roomId !== 'string' || !UUID_PATTERN.test(roomId)) throw new Error('Invalid room')
  return roomFrom(
    await request(
      `/custom-games/${roomId}`,
      { method: 'PATCH', body: JSON.stringify(validateSettingsUpdate(settings)) },
      typeof hostApiUrl === 'string' ? hostApiUrl : undefined
    )
  )!
}

const roomAction = async (
  roomId: unknown,
  suffix: string,
  init: RequestInit = {},
  hostApiUrl?: unknown
): Promise<CustomGameRoom | null> => {
  if (typeof roomId !== 'string' || !UUID_PATTERN.test(roomId)) throw new Error('Invalid room')
  return roomFrom(
    await request(
      `/custom-games/${roomId}${suffix}`,
      init,
      typeof hostApiUrl === 'string' ? hostApiUrl : undefined
    ),
    suffix === '/leave'
  )
}

export const joinCustomGame = (
  roomId: unknown,
  password?: unknown,
  host?: unknown
): Promise<CustomGameRoom> =>
  roomAction(
    roomId,
    '/join',
    {
      method: 'POST',
      body: JSON.stringify({ password: validatePassword(password) })
    },
    host
  ) as Promise<CustomGameRoom>
export const leaveCustomGame = (roomId: unknown, host?: unknown): Promise<CustomGameRoom | null> =>
  roomAction(roomId, '/leave', { method: 'POST' }, host)
export const startCustomGame = (roomId: unknown, host?: unknown): Promise<CustomGameRoom> =>
  roomAction(roomId, '/start', { method: 'POST' }, host) as Promise<CustomGameRoom>
export const addCustomGameBot = (roomId: unknown, host?: unknown): Promise<CustomGameRoom> =>
  roomAction(roomId, '/bots', { method: 'POST' }, host) as Promise<CustomGameRoom>
export const setCustomGameTeamCapacity = (
  roomId: unknown,
  team: unknown,
  capacity: unknown,
  host?: unknown
): Promise<CustomGameRoom> => {
  if (team !== 1 && team !== 2) throw new Error('Invalid custom game team')
  if (!Number.isInteger(capacity) || Number(capacity) < 1 || Number(capacity) > 8) {
    throw new Error('Invalid custom game capacity')
  }
  return roomAction(
    roomId,
    '/team-capacity',
    {
      method: 'PATCH',
      body: JSON.stringify({ team, capacity })
    },
    host
  ) as Promise<CustomGameRoom>
}
export const setCustomGameBotDifficulty = async (
  roomId: unknown,
  playerId: unknown,
  difficulty: unknown,
  host?: unknown
): Promise<CustomGameRoom> => {
  if (typeof playerId !== 'string' || !UUID_PATTERN.test(playerId) || !isBotDifficulty(difficulty))
    throw new Error('Invalid bot difficulty update')
  return roomAction(
    roomId,
    `/members/${playerId}/difficulty`,
    {
      method: 'PATCH',
      body: JSON.stringify({ difficulty })
    },
    host
  ) as Promise<CustomGameRoom>
}
export const moveCustomGameMember = async (
  roomId: unknown,
  playerId: unknown,
  team: unknown,
  host?: unknown
): Promise<CustomGameRoom> => {
  if (typeof playerId !== 'string' || !UUID_PATTERN.test(playerId))
    throw new Error('Invalid player')
  if (team !== 0 && team !== 1 && team !== 2) throw new Error('Invalid custom game slot')
  return roomAction(
    roomId,
    `/members/${playerId}/team`,
    {
      method: 'PATCH',
      body: JSON.stringify({ team })
    },
    host
  ) as Promise<CustomGameRoom>
}
export const moveCustomGameServer = (
  roomId: unknown,
  targetNodeId: unknown,
  host?: unknown
): Promise<CustomGameRoom> => {
  if (typeof targetNodeId !== 'string' || targetNodeId.length < 1 || targetNodeId.length > 128) {
    throw new Error('Invalid destination server')
  }
  return roomAction(
    roomId,
    '/move',
    { method: 'POST', body: JSON.stringify({ targetNodeId }) },
    host
  ) as Promise<CustomGameRoom>
}
export const kickCustomGameMember = async (
  roomId: unknown,
  playerId: unknown,
  host?: unknown
): Promise<CustomGameRoom | null> => {
  if (typeof playerId !== 'string' || !UUID_PATTERN.test(playerId))
    throw new Error('Invalid player')
  return roomAction(roomId, `/members/${playerId}`, { method: 'DELETE' }, host)
}

export const getCustomGameChatHistory = async (
  roomId: unknown,
  host?: unknown
): Promise<CustomGameChatMessage[]> => {
  if (typeof roomId !== 'string' || !UUID_PATTERN.test(roomId)) throw new Error('Invalid room')
  if (host !== undefined && typeof host !== 'string') throw new Error('Invalid custom game server')
  const body = await request(`/custom-games/${roomId}/messages`, {}, host)
  if (
    !isObject(body) ||
    !Array.isArray(body.messages) ||
    !body.messages.every((entry) => isCustomGameChatMessage(entry) && entry.roomId === roomId)
  ) {
    throw new Error('The custom game server returned invalid chat messages')
  }
  return body.messages
}

export const sendCustomGameChatMessage = async (
  roomId: unknown,
  rawMessage: unknown,
  host?: unknown
): Promise<CustomGameChatMessage> => {
  if (typeof roomId !== 'string' || !UUID_PATTERN.test(roomId)) throw new Error('Invalid room')
  if (host !== undefined && typeof host !== 'string') throw new Error('Invalid custom game server')
  if (typeof rawMessage !== 'string' || !rawMessage.trim() || rawMessage.trim().length > 300) {
    throw new Error('Chat messages must contain 1–300 characters')
  }
  const body = await request(
    `/custom-games/${roomId}/messages`,
    { method: 'POST', body: JSON.stringify({ message: rawMessage.trim() }) },
    host
  )
  if (!isObject(body) || !isCustomGameChatMessage(body.message) || body.message.roomId !== roomId) {
    throw new Error('The custom game server returned an invalid chat message')
  }
  return body.message
}
