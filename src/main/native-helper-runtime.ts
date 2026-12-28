import { app } from 'electron'
import { boundDiagnosticReply } from './game/game-console-logs'
import { runHelperMicrophone } from './helper-microphone'
import { collectDiagnosticIssueLogs } from './diagnostic-logs'
import { createHash } from 'node:crypto'
import { readFile, mkdir, lstat } from 'node:fs/promises'
import { join, isAbsolute } from 'node:path'
import { createConnection } from 'node:net'
import { setNativeHelperApiUrl, LOCAL_DEVELOPMENT } from './config'
import { acceptNativeHelperSession, getSessionPlayerId, getSessionToken } from './auth'
import { API_BASE_URL } from './config'
import { requestHelperDevice } from './anticheat/helper-process'
import { parseDeviceStatus } from './anticheat/hardware-fingerprint'
import {
  getGameSettings,
  saveGameSettings,
  saveNextClientIntegration,
  saveFastSwitch,
  saveVoicePttKey,
  savePlayerPingKey,
  saveLightweightHud,
  saveKillCards,
  saveGameDisplay
} from './game/game-settings'
import { shutdownManagedGame } from './game/cs16-launcher'
import { startMatchAssetPreload, startSkinAssetSync } from './game/match-assets'
import { repairSkinAssets } from './game/skin-asset-maintenance'
import { writeLiveSessionFile } from './game/live-session-file'
import { configureNativeHelperSharedAssets } from './game/shared-skin-storage'
import { LegacyGameService } from './game/legacy-game-service'
import {
  launchCs13Match,
  getActiveCs13ScoreboardDirectory,
  updateCs13Crosshair,
  updateCs13HudPreferences
} from './game/cs13-match-launcher'
import {
  detectNextClientFolder,
  installManagedNextClient,
  cancelNextClientInstaller
} from './game/nextclient-installer'

// stdout is a bounded machine protocol. Tokens and connection credentials never
// enter argv, a log file, or persisted account storage.
console.log = console.info = console.warn = console.error = (): void => undefined
const index = process.argv.indexOf('--native-helper-runtime')
const dataRoot = process.argv[index + 1]
const port = Number(process.argv[index + 2])
const capability = process.argv[index + 3]
if (!dataRoot || !isAbsolute(dataRoot)) throw new Error('Invalid helper data root')
if (
  !Number.isInteger(port) ||
  port < 1024 ||
  port > 65535 ||
  !/^[a-f0-9]{64}$/.test(capability ?? '')
)
  throw new Error('Invalid runtime control channel')
const channel = createConnection({ host: '127.0.0.1', port })
const emit = (value: unknown): void => {
  channel.write(JSON.stringify(value) + '\n')
}
channel.once('connect', () => emit({ protocol: 1, capability }))
channel.on('error', () => {
  void stop(1)
})
channel.on('close', () => {
  if (!stopping) void stop(1)
})
configureNativeHelperSharedAssets(app.getPath('userData'))
app.setPath('userData', join(dataRoot, 'runtime-data'))
app.setPath('sessionData', join(dataRoot, 'runtime-data', 'chromium'))
app.on('window-all-closed', () => {
  /* Offscreen windows are owned by the game session. */
})
let stopping = false
let auxiliaryRuntime = false
let revokeOnExit = false
const startedAt = Date.now()
let poll: NodeJS.Timeout | undefined
let voiceHeartbeat: NodeJS.Timeout | undefined
let voiceWrites: Promise<void> = Promise.resolve()
let voiceState = { matchId: '', team: false, party: false }
function publishVoice(): void {
  const data = JSON.stringify(voiceState)
  voiceWrites = voiceWrites
    .catch(() => undefined)
    .then(() => writeLiveSessionFile(join(dataRoot, 'voice-ptt.json'), data))
}
async function stop(code = 0): Promise<void> {
  if (stopping) return
  stopping = true
  clearInterval(poll)
  clearInterval(voiceHeartbeat)
  if (!auxiliaryRuntime) {
    voiceState = { ...voiceState, team: false, party: false }
    publishVoice()
    await voiceWrites.catch(() => undefined)
  }
  try {
    if (!auxiliaryRuntime) await shutdownManagedGame()
  } catch {
    code = 1
  }
  if (revokeOnExit && getSessionToken()) {
    await fetch(`${API_BASE_URL}/auth/logout`, {
      method: 'POST',
      headers: { authorization: `Bearer ${getSessionToken()}` },
      redirect: 'error',
      signal: AbortSignal.timeout(3000)
    })
      .then((response) => response.body?.cancel())
      .catch(() => undefined)
  }
  const timeout = setTimeout(() => app.exit(code), 2000)
  channel.end(() => {
    clearTimeout(timeout)
    app.exit(code)
  })
}
app.on('before-quit', (event) => {
  event.preventDefault()
  void stop()
})
process.on('SIGTERM', () => {
  void stop()
})
process.on('SIGINT', () => {
  void stop()
})

const DEMO_ERROR_CODES = [
  'MATCH_DEMO_BUSY',
  'MATCH_DEMO_UNAVAILABLE',
  'MATCH_DEMO_ACCESS_FAILED',
  'MATCH_DEMO_INSTALLATION',
  'MATCH_DEMO_CS13_INSTALLATION',
  'MATCH_DEMO_ADMIN_DECLINED'
]
let lastPreferences = ''
let activeGame: 'cs16' | 'cs13' = 'cs16'
let stage = 'control'
async function syncPreferences(initial = false): Promise<void> {
  const bytes = await readFile(join(dataRoot, 'web-helper.json'))
  if (bytes.length > 16384) throw new Error('Invalid helper preferences')
  const raw = bytes.toString('utf8')
  if (raw === lastPreferences && !initial) return
  const prefs = JSON.parse(raw) as {
    cs16?: unknown
    cs13?: unknown
    settings: {
      enhancementsEnabled: unknown
      fastSwitchEnabled: unknown
      playerPingKey: unknown
      customScoreboardEnabled?: unknown
      lightweightHud: unknown
      killCardsEnabled: unknown
      display: unknown
      voicePttKeys?: unknown[]
    }
  }
  const folder = activeGame === 'cs13' ? prefs.cs13 : prefs.cs16
  if (typeof folder !== 'string' || !isAbsolute(folder))
    throw new Error('Choose a Counter-Strike folder first')
  if (initial) {
    if (activeGame === 'cs13') {
      const profile = await new LegacyGameService({
        settingsPath: join(app.getPath('userData'), 'cs13-installation.json'),
        platform: process.platform,
        chooseFolder: async () => folder,
        isBusy: () => false,
        launch: async () => undefined
      }).choose()
      if (!profile.ok || !profile.value?.installation)
        throw new Error('legacy.error.invalidInstallation')
    } else await saveGameSettings(folder)
  }
  const s = prefs.settings
  const appliedPath = join(app.getPath('userData'), 'helper-preferences.json')
  const applied = await readFile(appliedPath, 'utf8')
    .then((raw) => JSON.parse(raw) as { enhancementsEnabled?: unknown })
    .catch(() => null)
  const previous = await getGameSettings()
  if (
    !previous.nextClientIntegrationDisabledReason ||
    applied?.enhancementsEnabled !== s.enhancementsEnabled
  )
    await saveNextClientIntegration(s.enhancementsEnabled)
  await saveFastSwitch(s.fastSwitchEnabled)
  await savePlayerPingKey(s.playerPingKey)
  if (s.customScoreboardEnabled !== undefined) {
    const { saveCustomScoreboard } = await import('./game/game-settings')
    await saveCustomScoreboard(s.customScoreboardEnabled)
  }
  await saveLightweightHud(s.lightweightHud)
  await saveKillCards(s.killCardsEnabled)
  await saveGameDisplay(s.display)
  if (Array.isArray(s.voicePttKeys) && s.voicePttKeys.length === 2) {
    await saveVoicePttKey(s.voicePttKeys[0])
    await saveVoicePttKey(`party:${s.voicePttKeys[1]}`)
  }
  // Account restoration uses the existing parser and sync, including account
  // switching. A previous player's local profile cannot replace this account.
  const synced = await getGameSettings(true)
  await Promise.all([updateCs13Crosshair(synced.crosshair), updateCs13HudPreferences(synced)])
  await writeLiveSessionFile(
    appliedPath,
    JSON.stringify({ enhancementsEnabled: s.enhancementsEnabled })
  )
  lastPreferences = raw
}

async function run(input: unknown): Promise<void> {
  if (!input || typeof input !== 'object') throw new Error('Invalid runtime request')
  const request = input as Record<string, unknown>
  if (
    request.protocol !== 1 ||
    typeof request.apiOrigin !== 'string' ||
    ![
      'check',
      'microphone',
      'diagnostics',
      'detectNextClient',
      'installNextClient',
      'syncAssets',
      'repairAssets',
      'launch',
      'launchPartner',
      'watchDemo'
    ].includes(String(request.action)) ||
    Object.keys(request).some(
      (key) =>
        !['protocol', 'action', 'apiOrigin', 'token', 'matchId'].includes(key) &&
        !(request.action === 'launchPartner' && key === 'partner')
    )
  )
    throw new Error('Invalid runtime protocol')
  // A replay opens in a game this runtime does not supervise, so exit leaves it alone.
  auxiliaryRuntime =
    request.action === 'microphone' ||
    request.action === 'diagnostics' ||
    request.action === 'watchDemo'
  setNativeHelperApiUrl(request.apiOrigin)
  stage = 'startup'
  await app.whenReady()
  await mkdir(app.getPath('userData'), { recursive: true, mode: 0o700 })
  if (request.action === 'microphone') {
    await runHelperMicrophone(request.apiOrigin, emit)
    return
  }
  if (request.action === 'diagnostics') {
    if (
      request.matchId != null &&
      (typeof request.matchId !== 'string' ||
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(request.matchId))
    )
      throw new Error('Invalid diagnostic match')
    await acceptNativeHelperSession(request.token)
    const logs = await collectDiagnosticIssueLogs([], request.matchId ?? undefined, dataRoot)
    emit({ ok: true, logs: boundDiagnosticReply(logs) })
    return
  }
  if (request.action === 'watchDemo') {
    await acceptNativeHelperSession(request.token)
    stage = 'preferences'
    // The recording's protocol picks the game, so make both saved folders known.
    for (const game of ['cs13', 'cs16'] as const) {
      activeGame = game
      await syncPreferences(true).catch(() => undefined)
    }
    stage = 'game'
    const { playDemo } = await import('./demo-playback')
    const { getMatchmakingNodes } = await import('./matchmaking-regions')
    try {
      await playDemo(request.matchId, 'match', {
        sessionToken: getSessionToken,
        // The helper's game lock already refuses a replay while a match is running.
        busy: () => false,
        matchApiUrl: async () => String(request.apiOrigin),
        regionalOrigins: async () =>
          (await getMatchmakingNodes(false)).map((node) => node.publicApiUrl)
      })
    } catch (error) {
      // Fixed identifiers only; they tell the page which message to show.
      const code = error instanceof Error ? /MATCH_DEMO_[A-Z0-9_]+/.exec(error.message)?.[0] : null
      if (!code || !DEMO_ERROR_CODES.includes(code)) throw error
      emit({ ok: false, error: code, stage })
      return
    }
    emit({ ok: true })
    return
  }
  if (request.action === 'detectNextClient') {
    emit({ ok: true, folder: await detectNextClientFolder() })
    return
  }
  if (request.action === 'installNextClient') {
    const path = join(dataRoot, 'nextclient-progress.json')
    const cancel = setInterval(() => {
      void readFile(join(dataRoot, 'nextclient.cancel'))
        .then(() => cancelNextClientInstaller())
        .catch(() => undefined)
    }, 250)
    let writes: Promise<void> = Promise.resolve()
    try {
      const folder = await installManagedNextClient((progress) => {
        writes = writes.then(() =>
          writeLiveSessionFile(path, JSON.stringify({ status: 'installing', progress }))
        )
      })
      await writes
      await writeLiveSessionFile(path, JSON.stringify({ status: 'ready', folder }))
      emit({ ok: true, folder })
    } catch {
      await writes.catch(() => undefined)
      await writeLiveSessionFile(path, JSON.stringify({ status: 'error' }))
      throw new Error('NextClient setup failed')
    } finally {
      clearInterval(cancel)
    }
    return
  }
  const device = parseDeviceStatus(
    await requestHelperDevice({
      apiUrl: request.apiOrigin,
      allowInsecureLocal: LOCAL_DEVELOPMENT
    })
  )
  if (request.action === 'check') {
    let installationReady = false
    try {
      await syncPreferences(true)
      installationReady = true
    } catch {
      /* Folder selection remains available. */
    }
    emit({ ok: true, protocol: 1, device, competitiveReady: !device.banned && installationReady })
    return
  }
  if (device.banned) throw new Error('This device cannot join competitive matches')
  if (request.action === 'launchPartner') {
    await acceptNativeHelperSession(request.token)
    stage = 'game'
    const { launchNativePartnerServer } = await import('./native-partner-server')
    await launchNativePartnerServer(dataRoot, request.partner)
    emit({ ok: true })
    return
  }
  if (request.action === 'syncAssets' || request.action === 'repairAssets') {
    await acceptNativeHelperSession(request.token)
    await syncPreferences(true)
    let progressWrites: Promise<void> = Promise.resolve()
    const progress = (value: unknown): void => {
      progressWrites = progressWrites.then(() =>
        writeLiveSessionFile(join(dataRoot, 'asset-progress.json'), JSON.stringify(value))
      )
    }
    try {
      if (request.action === 'repairAssets') await repairSkinAssets(request.apiOrigin, progress)
      else await startSkinAssetSync(request.apiOrigin, progress)
      await progressWrites
      emit({ ok: true })
    } catch {
      await progressWrites.catch(() => undefined)
      await writeLiveSessionFile(
        join(dataRoot, 'asset-progress.json'),
        JSON.stringify({ status: 'error', completedFiles: 0, totalFiles: 0 })
      )
      throw new Error('Asset sync failed')
    }
    return
  }
  if (
    request.action !== 'launch' ||
    typeof request.matchId !== 'string' ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(request.matchId)
  )
    throw new Error('Invalid match request')
  await acceptNativeHelperSession(request.token)
  revokeOnExit = true
  stage = 'connection'
  const response = await fetch(
    `${request.apiOrigin}/matchmaking/matches/${request.matchId}/helper-connection`,
    {
      headers: { authorization: `Bearer ${request.token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000)
    }
  )
  const connection: unknown = await response.json()
  if (!response.ok || !connection || typeof connection !== 'object')
    throw new Error('Match connection is no longer available')
  const c = connection as Record<string, unknown>
  if (
    c.matchId !== request.matchId ||
    ![
      '5v5',
      '3v3',
      '2v2',
      'unrated',
      'legacy',
      'legacy_3v3',
      'cs13_3v3',
      'cs13_1v1',
      'ffa',
      'arena'
    ].includes(String(c.mode)) ||
    typeof c.host !== 'string' ||
    typeof c.port !== 'number' ||
    typeof c.password !== 'string' ||
    typeof c.joinToken !== 'string'
  )
    throw new Error('Invalid match connection')
  // The authenticated backend selects the adapter, never a browser argument.
  activeGame = c.mode === 'cs13_3v3' || c.mode === 'cs13_1v1' ? 'cs13' : 'cs16'
  stage = 'preferences'
  await syncPreferences(true)
  stage = 'assets'
  await startMatchAssetPreload(request.matchId, request.apiOrigin, undefined, activeGame)
  stage = 'game'
  voiceState.matchId = request.matchId
  voiceHeartbeat = setInterval(publishVoice, 500)
  const onVoicePtt = (active: boolean, kind: 'team' | 'party'): void => {
    voiceState = { ...voiceState, [kind]: active }
    publishVoice()
  }
  if (activeGame === 'cs13') {
    await launchCs13Match(
      {
        type: 'match_connect',
        matchId: request.matchId,
        host:
          c.host.toLowerCase() === 'csph.ddns.net' &&
          [27041, 27042, 27043, 27044, 27045, 27050].includes(c.port) &&
          process.env.COMPETITIVE16_PH_LAN_SLOT === String(c.port)
            ? '192.168.1.102'
            : c.host,
        port: c.port,
        password: c.password,
        joinToken: c.joinToken,
        ...(c.gameDirectory === 'cstrike' ? { gameDirectory: 'cstrike' as const } : {})
      },
      () => {
        void stop()
      },
      () => !stopping,
      request.apiOrigin,
      onVoicePtt,
      false,
      async (root, gameMod) => {
        const owner = getSessionPlayerId()
        if (!owner) return
        const lengths = await Promise.all(
          [root, join(root, gameMod)].map(async (dir) => {
            const file = await lstat(join(dir, 'qconsole.log')).catch(() => null)
            return file?.isFile() ? file.size : 0
          })
        )
        await writeLiveSessionFile(
          join(dataRoot, 'last-match-console.json'),
          JSON.stringify({
            ownerHash: createHash('sha256').update(owner).digest('hex'),
            matchId: request.matchId,
            root,
            gameMod,
            at: Date.now(),
            lengths
          })
        )
      }
    )
  } else {
    throw new Error('CS 1.6 sessions must use the native helper')
  }
  emit({
    ok: true,
    event: 'launched',
    sessionDirectory: getActiveCs13ScoreboardDirectory()
  })
  let refreshing = false
  let nextMatchCheck = Date.now() + 15_000
  poll = setInterval(() => {
    if (refreshing || stopping) return
    refreshing = true
    void (async () => {
      const logout = await readFile(join(dataRoot, 'runtime-logout.json'), 'utf8')
        .then((s) => JSON.parse(s) as { accountId: string; at: number })
        .catch(() => null)
      if (
        logout &&
        logout.accountId === getSessionPlayerId() &&
        logout.at >= startedAt &&
        logout.at <= Date.now()
      ) {
        await stop()
        return
      }
      await syncPreferences()
      if (Date.now() >= nextMatchCheck) {
        nextMatchCheck = Date.now() + 15_000
        const state = await fetch(
          `${request.apiOrigin}/matchmaking/matches/${request.matchId}/helper-connection`,
          {
            headers: { authorization: `Bearer ${request.token}` },
            redirect: 'error',
            signal: AbortSignal.timeout(5000)
          }
        ).catch(() => null)
        if (state && [401, 403, 404, 409, 410].includes(state.status)) await stop()
        await state?.body?.cancel()
      }
    })()
      .catch(() => {
        emit({ event: 'preferencesUnavailable' })
      })
      .finally(() => {
        refreshing = false
      })
  }, 1000)
  // Ownership tickets have the same fixed lifetime in the shared native path.
  setTimeout(
    () => {
      void stop()
    },
    2 * 60 * 60 * 1000
  ).unref()
  await new Promise<void>(() => {
    /* Game lifetime owns the background runtime. */
  })
}

let input = Buffer.alloc(0)
const startup = setTimeout(() => {
  void stop(1)
}, 30_000)
channel.on('data', (chunk: Buffer) => {
  input = Buffer.concat([input, chunk])
  if (input.length > 16384) {
    channel.removeAllListeners('data')
    channel.pause()
    input.fill(0)
    input = Buffer.alloc(0)
    void stop(1)
    return
  }
  const end = input.indexOf(10)
  if (end < 0) return
  clearTimeout(startup)
  channel.removeAllListeners('data')
  let request: unknown
  try {
    request = JSON.parse(input.subarray(0, end).toString('utf8'))
  } catch {
    void stop(1)
    return
  }
  input.fill(0)
  void run(request)
    .then(() => stop())
    .catch(async (error: unknown) => {
      // Only bounded stage/system identifiers enter local diagnostics. Raw
      // messages can contain account credentials or server connection data.
      const systemCode =
        error &&
        typeof error === 'object' &&
        'code' in error &&
        typeof error.code === 'string' &&
        ['ENOENT', 'EACCES', 'ENOEXEC', 'EPERM', 'ECONNREFUSED', 'ETIMEDOUT'].includes(error.code)
          ? error.code
          : 'runtimeUnavailable'
      await writeLiveSessionFile(
        join(dataRoot, 'runtime-error.json'),
        JSON.stringify({
          at: new Date().toISOString(),
          stage,
          code: systemCode
        })
      ).catch(() => undefined)
      emit({
        ok: false,
        error: systemCode,
        stage,
        ...(!app.isPackaged && LOCAL_DEVELOPMENT && error instanceof Error
          ? { diagnostic: error.message }
          : {})
      })
      void stop(1)
    })
})
