import * as winterModes from '../src/renderer/src/features/matchmaking/winter-ffa-label.ts'
import { requestBotMatch } from '../src/shared/bot-match-request.ts'
import { gameForMode } from '../src/shared/game-version.ts'
import { MatchmakingDiagnostics } from '../src/shared/matchmaking-diagnostics.ts'
import { matchmakingRegionSelection } from '../src/shared/matchmaking-region-selection.ts'
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'
import { create } from 'zustand'
import { readyResponseFromServer } from '../src/shared/matchmaking-ready-response.ts'
import * as sharedMatchmaking from '../src/shared/matchmaking.ts'

test('Play with Bots waits for an invitation, ignores repeated clicks, and shows server refusals', async () => {
  const h = await harness()
  h.store.setState({ queueStatus: 'queued', match: null, botFillOptIn: false })
  const pending = h.store.getState().playWithBots()
  await h.store.getState().playWithBots()
  assert.equal(h.requests.filter((r) => r[0] === 'play_with_bots').length, 1)
  assert.equal(h.store.getState().botMatchPending, true)
  assert.equal(h.feedback.filter((f) => f.type === 'success').length, 0)
  h.emit({
    type: 'match_found',
    matchId: 'fresh-bot-match',
    mode: 'cs13_3v3',
    mapId: 'de_dust2',
    teams: { teamA: [], teamB: [] }
  })
  await pending
  assert.equal(h.store.getState().queueStatus, 'match_found')
  assert.equal(h.store.getState().botMatchPending, false)
  assert.equal(h.feedback.filter((f) => f.type === 'success').length, 1)
  h.store.setState({ queueStatus: 'queued', match: null, botFillOptIn: false })
  const rejected = h.store.getState().playWithBots()
  h.emit({
    type: 'error',
    code: 'BOT_FILL_NOT_AVAILABLE',
    message: 'Not queued',
    whileQueued: true
  })
  await rejected
  assert.equal(h.store.getState().botMatchPending, false)
  assert.equal(h.feedback.at(-1).type, 'error')
  assert.equal(h.feedback.at(-1).isLoading, false)
})

test('ranked bot admission keeps the queue until a separate ranked invitation arrives', async () => {
  const h = await harness()
  h.store.setState({ queueStatus: 'queued', queueStartedAt: 123, selectedMode: '3v3', match: null })
  const pending = h.store.getState().playWithBots()
  const found = {
    type: 'match_found',
    mode: '3v3',
    mapId: 'de_dust2',
    teams: { teamA: [], teamB: [] }
  }
  h.emit({ ...found, matchId: 'bot-session', whileQueued: true })
  await pending
  assert.equal(h.store.getState().queueStatus, 'queued')
  assert.equal(h.store.getState().queueStartedAt, 123)
  assert.equal(h.store.getState().match, null)
  assert.equal(h.feedback.at(-1).type, 'success')
  assert.equal(h.feedback.at(-1).render, 'warmup.preparing')
  h.emit({ ...found, matchId: 'human-match' })
  assert.equal(h.store.getState().queueStatus, 'match_found')
  assert.equal(h.store.getState().match.matchId, 'human-match')
})

async function harness({
  checkFiles = async () => true,
  party = null,
  fail = false,
  settings,
  savedMaps,
  web = false,
  failLeave = false
} = {}) {
  const requests = []
  const feedback = []
  const mmrUpdates = []
  const listeners = new Set()
  const emit = (event) => {
    for (const listener of listeners) listener(event)
  }
  const completed = {
    matchId: 'finished-fy',
    mode: 'arena',
    mapId: 'fy_pool_day',
    teams: { teamA: [], teamB: [] },
    winner: 1,
    teamAScore: 9,
    teamBScore: 7,
    players: []
  }
  const context = vm.createContext({
    window: {
      setInterval: () => 1,
      clearInterval() {
        return undefined
      },
      setTimeout() {
        return undefined
      },
      api: {
        gameSettings: { get: settings ?? (async () => ({ cs16ExecutablePath: '/games/hl' })) },
        matchmaking: {
          async playWithBots() {
            requests.push(['play_with_bots'])
          },
          async leaveFfa(matchId) {
            requests.push(['leave_ffa', matchId])
            if (failLeave) throw new Error('offline')
          },
          onEvent(listener) {
            listeners.add(listener)
            return () => listeners.delete(listener)
          },
          async connect() {
            return undefined
          },
          async joinQueue(...args) {
            requests.push(args)
            if (fail) throw new Error('offline')
          }
        }
      }
    },
    console,
    Date,
    Set
  })
  const source = ts.transpileModule(
    await readFile(
      new URL('../src/renderer/src/features/matchmaking/matchmaking.store.ts', import.meta.url),
      'utf8'
    ),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }
  ).outputText
  const diagnostics = new MatchmakingDiagnostics()
  const dependencies = {
    '../../../../shared/bot-match-request': { requestBotMatch },
    '../settings/game-availability': { configuredGames: async () => [] },
    '../../../../shared/game-version': { gameForMode },
    './pcash-bets.store': {
      usePCashBetsStore: { getState: () => ({ load: async () => {} }) }
    },
    '../../diagnostic-logs': { rendererMatchmakingDiagnostics: diagnostics },
    '../../../../shared/queue-left-reason': {
      queueLeftNoticeKey: (reason, requeued = false) =>
        reason === 'ADMIN_REMOVED'
          ? 'matchmaking.adminRemoved'
          : reason === 'OFFLINE_EXPIRED'
            ? requeued
              ? 'matchmaking.offlineExpiredRequeued'
              : 'matchmaking.offlineExpired'
            : null,
      queueLeftReasonForErrorCode: (code) =>
        code === 'ADMIN_QUEUE_REMOVED'
          ? 'ADMIN_REMOVED'
          : code === 'QUEUE_OFFLINE_EXPIRED'
            ? 'OFFLINE_EXPIRED'
            : null
    },
    '../skins/asset-download-gate': { waitForGameFiles: checkFiles },
    './web-helper-required.store': {
      ensureRequiredWebHelper: async () => true,
      webHelperRequiredByCommunity: () => false,
      demandWebHelper: () => undefined,
      isWebHelperRequiredError: () => false
    },
    './web-helper-prompt.store': {
      useWebHelperPromptStore: { getState: () => ({ competitiveReady: false }) }
    },
    '../../../../shared/matchmaking-region-selection': { matchmakingRegionSelection },
    './queue-warmup.store': {
      useQueueWarmupStore: {
        getState: () => ({
          reset() {
            return undefined
          },
          handleEvent() {
            return undefined
          }
        })
      }
    },
    'react-toastify': {
      toast: {
        info: (message, options) => feedback.push({ type: 'info', message, ...options }),
        loading: (message) => {
          feedback.push({ pending: message })
          return 1
        },
        update: (id, options) => feedback.push({ id, ...options })
      }
    },
    zustand: { create },
    './friendly-fire-message': { friendlyFireMessage: (text) => text },
    '../../../../shared/anti-cheat': { ANTI_CHEAT_CANCELLED_MESSAGE: 'cancelled' },
    '../../../../shared/matchmaking': {
      ...sharedMatchmaking,
      allowsManualMatchConnection: () => false
    },
    '../../../../shared/matchmaking-ready-time': { readyCheckRemainingMs: () => 0 },
    '../../../../shared/matchmaking-ready-response': { readyResponseFromServer },
    '../../../../shared/server-clock': {
      serverClockNow: () => Date.now(),
      syncServerClock() {
        return undefined
      }
    },
    '../auth/auth.store': {
      useAuthStore: create(() => ({
        session: { player: { id: 'me' } },
        setMmr: (mmr) => mmrUpdates.push(mmr),
        refreshSession: async () => {}
      }))
    },
    '../party/party.store': { usePartyStore: { getState: () => ({ party }) } },
    '../i18n/i18n': {
      translate: (_lang, key) => key,
      useLanguageStore: { getState: () => ({ language: 'en' }) }
    },
    './custom-games.store': { useCustomGamesStore: { getState: () => ({ currentRoom: null }) } },
    '../../web-runtime': { isWebRuntime: () => web, isMobileWeb: () => false },
    './winter-ffa-label': winterModes,
    './play-with-bots': {
      searchAsksForBots: (until, now = Date.now()) => until !== null && now <= until
    },
    './custom-mode-name': { customModeName: (choice, t) => t(winterModes.customModeLabel(choice)) },
    './matchmaking-preferences': {
      readMatchmakingPreferences: () => ({
        mapIdsByMode: savedMaps ? { arena: savedMaps } : {}
      }),
      saveMatchmakingPreferences() {
        return undefined
      }
    }
  }
  const module = new vm.SourceTextModule(source, { context })
  await module.link((name) => {
    const exports = dependencies[name]
    assert.ok(exports, `Unexpected import: ${name}`)
    return new vm.SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
      },
      { context }
    )
  })
  await module.evaluate()
  const store = module.namespace.useMatchmakingStore
  await store.getState().connect()
  store.setState({
    connectionStatus: 'ready',
    queueStatus: 'idle',
    completedMatch: completed,
    selectedMode: 'arena',
    selectedMapIds: ['fy_pool_day'],
    mapsStatus: 'ready',
    maps: ['fy_pool_day', 'fy_iceworld'].map((id) => ({
      id,
      supportedModes: ['arena'],
      webModes: ['arena']
    })),
    nodes: [{ id: 'node', region: 'asia', available: true, latencyMs: 40 }],
    selectedNodeId: 'node',
    allowRegionExpansion: false
  })
  return {
    store,
    auth: dependencies['../auth/auth.store'].useAuthStore,
    completed,
    requests,
    mmrUpdates,
    feedback,
    emit: (message) => emit(message)
  }
}

for (const mode of ['ffa', 'arena'])
  test(`${mode} can leave after game exit, updates its roster, and rejoin the same public round`, async () => {
    const h = await harness()
    const found = {
      type: 'match_found',
      matchId: 'public-round',
      mode,
      mapId: 'de_dust2',
      region: 'sea',
      hostApiUrl: 'https://sea.invalid',
      teams: { teamA: [{ id: 'self', username: 'Player' }], teamB: [] }
    }
    h.emit(found)
    h.emit({
      ...found,
      teams: { teamA: [{ id: 'bot', username: 'Bot' }], teamB: [] },
      type: 'match_roster'
    })
    assert.equal(h.store.getState().match.teams.teamA[0].id, 'bot')
    h.emit({
      type: 'match_connect',
      matchId: found.matchId,
      host: '192.0.2.1',
      port: 27020,
      password: ''
    })
    h.emit({ type: 'game_process_exited', matchId: found.matchId, code: 0, signal: null })
    await h.store.getState().leaveFfa()
    assert.equal(h.requests[0][0], 'leave_ffa')
    assert.equal(h.feedback.length, 2)
    assert.equal(h.feedback[1].type, 'success')
    assert.equal(h.feedback[1].isLoading, false)
    h.emit({
      type: 'match_cancelled',
      matchId: found.matchId,
      reason: 'PLAYER_DECLINED',
      message: 'Left FFA.'
    })
    assert.equal(h.store.getState().match, null)
    assert.equal(h.store.getState().queueStatus, 'idle')
    assert.equal(h.store.getState().error, null)
    h.store.setState({ queueStatus: 'joining' })
    h.emit(found)
    assert.equal(h.store.getState().match.matchId, found.matchId)
    h.store.setState({ match: { ...found, mode: '5v5' } })
    await h.store.getState().leaveFfa()
    assert.equal(h.requests.length, 1)
  })

for (const message of ['Left FFA.', 'Left Arena.', 'Arena connection cancelled.']) {
  test(`Arena cancellation after failed preparation does not show a leave error: ${message}`, async () => {
    const h = await harness()
    h.emit({
      type: 'match_found',
      matchId: 'failed-arena',
      mode: 'arena',
      mapId: 'fy_pool_day',
      region: 'sea',
      hostApiUrl: 'https://sea.invalid',
      teams: { teamA: [], teamB: [] }
    })
    h.emit({ type: 'error', code: 'MATCH_PREPARATION_FAILED', message: 'Asset preparation failed' })
    h.emit({ type: 'match_cancelled', matchId: 'failed-arena', reason: 'PLAYER_DECLINED', message })
    assert.equal(h.store.getState().match, null)
    assert.equal(h.store.getState().queueStatus, 'idle')
    assert.equal(h.store.getState().error, null)
  })
}

test('Arena queue again keeps the saved pool and manual region after consent', async () => {
  const h = await harness({ savedMaps: ['fy_pool_day', 'fy_iceworld'] })
  h.emit({ type: 'match_finished', ...h.completed })
  assert.equal(h.requests.length, 0)
  assert.equal(await h.store.getState().queueAgain(), true)
  assert.deepEqual(JSON.parse(JSON.stringify(h.requests[0])), [
    'arena',
    ['fy_pool_day', 'fy_iceworld'],
    false,
    'asia',
    ['asia'],
    false
  ])
  assert.equal(h.store.getState().completedMatch, null)
})

test('failure preserves results and allows retry', async () => {
  const h = await harness({ fail: true })
  assert.equal(await h.store.getState().queueAgain(), false)
  assert.equal(h.store.getState().completedMatch, h.completed)
  assert.equal(h.store.getState().queueAgainStatus, 'error')
  assert.equal(await h.store.getState().queueAgain(), false)
  assert.equal(h.requests.length, 2)
})

test('rapid double clicks issue one request and keep results visible during preparation', async () => {
  let release
  const h = await harness({
    settings: () =>
      new Promise((resolve) => {
        release = resolve
      })
  })
  const pending = h.store.getState().queueAgain()
  assert.equal(h.store.getState().queueAgainStatus, 'joining')
  assert.equal(h.store.getState().completedMatch, h.completed)
  assert.equal(await h.store.getState().queueAgain(), false)
  release({ cs16ExecutablePath: '/games/hl' })
  assert.equal(await pending, true)
  assert.equal(h.requests.length, 1)
})

test('party members cannot queue for their leader', async () => {
  const h = await harness({ party: { leaderId: 'leader', members: [] } })
  assert.equal(await h.store.getState().queueAgain(), false)
  assert.equal(h.requests.length, 0)
})

test('unavailable maps and missing installation keep results for review', async () => {
  for (const options of [{ savedMaps: ['removed_map'] }, { settings: async () => ({}) }]) {
    const h = await harness(options)
    assert.equal(await h.store.getState().queueAgain(), false)
    assert.equal(h.requests.length, 0)
    assert.equal(h.store.getState().completedMatch, h.completed)
    assert.equal(h.store.getState().queueAgainStatus, 'error')
  }
})

test('FFA and disconnected clients do not requeue through the Arena prompt', async () => {
  const h = await harness()
  h.store.setState({ completedMatch: { ...h.completed, mode: 'ffa' } })
  assert.equal(await h.store.getState().queueAgain(), false)
  h.store.setState({ completedMatch: h.completed, connectionStatus: 'disconnected' })
  assert.equal(await h.store.getState().queueAgain(), false)
  assert.equal(h.requests.length, 0)
})

test('server-confirmed party queue clears stale match results for every member', async () => {
  const h = await harness()
  h.emit({
    type: 'queue_joined',
    mode: 'arena',
    mapIds: ['fy_pool_day'],
    region: 'asia',
    allowRegionExpansion: false
  })
  assert.equal(h.store.getState().completedMatch, null)
  assert.equal(h.store.getState().queueStatus, 'queued')
})

test('decline requeue restores original wait and clears the ready check without client-side join', async () => {
  for (const replayFirst of [false, true]) {
    const h = await harness()
    const oldMatch = {
      matchId: 'declined',
      mode: '5v5',
      mapId: 'de_dust2',
      teams: { teamA: [], teamB: [] }
    }
    h.store.setState({
      queueStatus: 'ready_check',
      match: oldMatch,
      readyResponse: 'accepted',
      readyDeadline: '2026-10-20T00:15:00Z'
    })
    const cancelled = {
      type: 'match_cancelled',
      matchId: oldMatch.matchId,
      reason: 'PLAYER_DECLINED',
      message: 'A player declined.'
    }
    const joined = {
      type: 'queue_joined',
      requeuedFromMatchId: oldMatch.matchId,
      mode: '5v5',
      mapIds: ['de_dust2', 'de_inferno'],
      region: 'sg',
      allowRegionExpansion: true,
      botFillOptIn: true,
      queuedAt: '2026-10-20T00:00:00Z'
    }
    if (!replayFirst) h.emit(cancelled)
    h.emit(joined)
    h.emit(cancelled)
    h.emit(joined)
    assert.equal(h.store.getState().queueStatus, 'queued')
    assert.equal(h.store.getState().queueStartedAt, Date.parse(joined.queuedAt))
    assert.equal(h.store.getState().match, null)
    assert.equal(h.store.getState().readyDeadline, null)
    assert.equal(h.store.getState().readyResponse, 'pending')
    assert.equal(h.store.getState().botFillOptIn, true)
    assert.equal(h.store.getState().error, null)
    assert.equal(h.requests.length, 0)
  }
})

test('late cancellation and requeue events cannot replace a newer ready check', async () => {
  const h = await harness()
  const match = {
    matchId: 'new-match',
    mode: '5v5',
    mapId: 'de_dust2',
    teams: { teamA: [], teamB: [] }
  }
  h.store.setState({ queueStatus: 'ready_check', match })
  h.emit({
    type: 'queue_joined',
    requeuedFromMatchId: 'old-match',
    mode: '5v5',
    mapIds: ['de_inferno'],
    region: 'sg',
    allowRegionExpansion: false
  })
  h.emit({
    type: 'match_cancelled',
    matchId: 'old-match',
    reason: 'PLAYER_DECLINED',
    message: 'Old cancellation'
  })
  assert.equal(h.store.getState().queueStatus, 'ready_check')
  assert.equal(h.store.getState().match, match)
})

test('warmup lifecycle events leave ranked queue time, position and ready check unchanged', async () => {
  const h = await harness()
  h.store.setState({
    queueStatus: 'queued',
    selectedMode: '5v5',
    queueStartedAt: 123456,
    queuePosition: 4
  })
  for (const event of [
    {
      type: 'match_found',
      matchId: 'warmup',
      mode: 'arena',
      mapId: 'fy_pool_day',
      teams: { teamA: [], teamB: [] }
    },
    { type: 'match_connect', matchId: 'warmup', host: '127.0.0.1', port: 27015, password: 'test' },
    { type: 'match_cancelled', matchId: 'warmup', reason: 'PLAYER_DECLINED' },
    { type: 'game_process_exited', matchId: 'warmup', code: 0, signal: null },
    { type: 'error', code: 'WARMUP_FAILED', message: 'failed' }
  ])
    h.emit({ ...event, whileQueued: true })
  assert.equal(h.store.getState().queueStatus, 'queued')
  assert.equal(h.store.getState().queueStartedAt, 123456)
  assert.equal(h.store.getState().queuePosition, 4)
  const ranked = {
    matchId: 'ranked',
    mode: '5v5',
    mapId: 'de_dust2',
    teams: { teamA: [], teamB: [] }
  }
  h.store.setState({ queueStatus: 'ready_check', match: ranked })
  h.emit({ type: 'match_finished', matchId: 'warmup', whileQueued: true, players: [] })
  assert.equal(h.store.getState().queueStatus, 'ready_check')
  assert.equal(h.store.getState().match.matchId, 'ranked')
})

test('automatic queue excludes distant regions even with an old expansion opt-out', async () => {
  const h = await harness()
  h.store.setState({
    selectedNodeId: null,
    allowRegionExpansion: false,
    nodes: [
      { id: 'sg', region: 'sea', available: true, latencyMs: 55 },
      { id: 'euw', region: 'europe-east', available: true, latencyMs: 240 },
      { id: 'na', region: 'north-america', available: true, latencyMs: 300 }
    ]
  })
  assert.equal(await h.store.getState().queueAgain(), true)
  assert.deepEqual(JSON.parse(JSON.stringify(h.requests[0])).slice(2), [
    true,
    'sea',
    ['sea', 'europe-east'],
    false
  ])
})

test('MR8 settlement updates authoritative MMR once without resetting ranked search', async () => {
  const { store, emit, mmrUpdates } = await harness()
  store.setState({ queueStatus: 'queued', queuedAt: '2026-10-23T10:00:00Z', completedMatch: null })
  const result = {
    type: 'match_finished',
    whileQueued: true,
    mode: '5v5',
    matchId: 'mr8',
    players: [{ id: 'me', mmrAfter: 813 }]
  }
  emit(result)
  emit(result)
  assert.deepEqual(mmrUpdates, [813])
  assert.equal(store.getState().queueStatus, 'queued')
  assert.equal(store.getState().queuedAt, '2026-10-23T10:00:00Z')
  assert.equal(store.getState().completedMatch, null)
})

test('missed acceptance warns on next Play only, acknowledges once and survives reset', async () => {
  const h = await harness()
  const event = {
    type: 'match_cancelled',
    matchId: 'missed-match',
    reason: 'PLAYER_NOT_READY',
    message: 'Not ready',
    readyCheckFailed: true
  }
  h.emit(event)
  assert.equal(h.store.getState().readyWarningOpen, false)
  await h.store.getState().joinQueue()
  assert.equal(h.requests.length, 0)
  assert.equal(h.store.getState().readyWarningOpen, true)
  h.store.getState().reset()
  assert.equal(h.store.getState().readyWarningOpen, false)
  assert.equal(h.store.getState().showReadyWarning(), true)
  h.store.getState().acknowledgeReadyWarning()
  assert.equal(h.store.getState().readyWarningOpen, false)
  assert.equal(h.requests.length, 0)
  h.emit(event)
  assert.equal(h.store.getState().showReadyWarning(), false)
  h.emit({ ...event, matchId: 'missed-again' })
  assert.equal(h.store.getState().showReadyWarning(), true)
})

test('another player declining or a server failure does not warn this player', async () => {
  const h = await harness()
  for (const event of [
    { reason: 'PLAYER_DECLINED' },
    { reason: 'PLAYER_NOT_READY', readyCheckFailed: false },
    { reason: 'SERVER_START_FAILED', readyCheckFailed: true }
  ]) {
    h.emit({ type: 'match_cancelled', matchId: event.reason, message: 'Cancelled', ...event })
    assert.equal(h.store.getState().showReadyWarning(), false)
  }
})

for (const mode of ['ffa', 'arena'])
  test(`${mode} failed-launch leave can fail and retry with resolved toast feedback`, async () => {
    const h = await harness({ failLeave: true })
    h.store.setState({
      match: { matchId: 'failed-launch', mode },
      queueStatus: 'server_ready',
      gameExited: true
    })
    await h.store.getState().leaveFfa()
    assert.equal(h.requests.length, 1)
    assert.equal(h.store.getState().leavingFfa, false)
    assert.equal(h.store.getState().match.matchId, 'failed-launch')
    assert.equal(h.feedback[1].type, 'error')
    assert.equal(h.feedback[1].isLoading, false)
    await h.store.getState().leaveFfa()
    assert.equal(h.requests.length, 2)
  })

test('custom room context survives match completion for 1.3 results', async () => {
  const h = await harness()
  h.emit({ type: 'match_finished', ...h.completed, mode: 'cs13_3v3', isCustomRoom: true })
  assert.equal(h.store.getState().completedMatch.isCustomRoom, true)
  assert.equal(h.store.getState().completedMatch.mode, 'cs13_3v3')
})

test('switching accounts clears the old match, connection and completed match', async () => {
  const h = await harness()
  h.store.setState({
    match: { matchId: 'old-account-match' },
    connectionDetails: { host: 'old-host' },
    queueStatus: 'in_match'
  })
  h.auth.setState({ session: { player: { id: 'different-player' } } })
  assert.equal(h.store.getState().match, null)
  assert.equal(h.store.getState().connectionDetails, null)
  assert.equal(h.store.getState().completedMatch, null)
  assert.equal(h.store.getState().queueStatus, 'idle')
})

test('admin queue removal clears the queued state and explains the action', async () => {
  const h = await harness()
  h.store.setState({
    queueStatus: 'queued',
    queuedPlayers: 3,
    position: 2,
    queuedAt: new Date().toISOString()
  })
  h.emit({
    type: 'queue_left',
    mode: '5v5',
    mapIds: ['de_dust2'],
    reason: 'ADMIN_REMOVED',
    queueEntryId: 'old-entry'
  })
  assert.equal(h.store.getState().queueStatus, 'idle')
  assert.equal(h.store.getState().queuedPlayers, 0)
  assert.equal(h.store.getState().queuedAt, null)
  assert.equal(h.feedback.at(-1).type, 'info')
  assert.equal(h.feedback.at(-1).message, 'matchmaking.adminRemoved')
})

test('a delayed admin removal notice leaves a newer queue or match intact', async () => {
  const h = await harness()
  for (const queueStatus of ['queued', 'in_match']) {
    h.store.setState({ queueStatus, queuedPlayers: 4 })
    h.emit({
      type: 'error',
      code: 'ADMIN_QUEUE_REMOVED',
      message: 'matchmaking.adminRemoved',
      whileQueued: true
    })
    assert.equal(h.store.getState().queueStatus, queueStatus)
    assert.equal(h.store.getState().queuedPlayers, 4)
    assert.equal(h.feedback.at(-1).message, 'matchmaking.adminRemoved')
  }
})

test('ordinary queue departures do not show an admin removal notice', async () => {
  const h = await harness()
  h.store.setState({ queueStatus: 'queued' })
  h.emit({ type: 'queue_left', mode: '5v5', mapIds: ['de_dust2'] })
  assert.equal(h.store.getState().queueStatus, 'idle')
  assert.equal(h.feedback.length, 0)
})

test('a drop-in requeue keeps the finished result for the reopen notice', async () => {
  const h = await harness()
  const result = {
    matchId: 'finished-pub',
    mode: '5v5',
    mapId: 'de_dust2',
    teams: { teamA: [], teamB: [] },
    winner: 1,
    teamAScore: 13,
    teamBScore: 7,
    players: []
  }
  h.store.setState({ queueStatus: 'idle', match: null, completedMatch: result })
  h.emit({
    type: 'queue_joined',
    requeuedFromMatchId: 'finished-pub',
    mode: '5v5',
    mapIds: ['de_dust2'],
    region: 'sg',
    allowRegionExpansion: false
  })
  assert.equal(h.store.getState().queueStatus, 'queued')
  assert.equal(h.store.getState().completedMatch, null)
  assert.equal(h.store.getState().missedResult, result)
  h.store.getState().reopenMissedResult()
  assert.equal(h.store.getState().completedMatch, result)
  assert.equal(h.store.getState().missedResult, null)
  h.store.setState({ missedResult: result, completedMatch: null })
  h.store.getState().dismissMissedResult()
  assert.equal(h.store.getState().missedResult, null)
})

test('repeated Find a Game clicks send one queue request and allow a later retry', async () => {
  let release
  const h = await harness({
    fail: true,
    settings: () => new Promise((resolve) => (release = resolve))
  })
  const clicks = [1, 2, 3].map(() => h.store.getState().joinQueue())
  await new Promise((resolve) => setImmediate(resolve))
  release({ cs16ExecutablePath: '/games/hl' })
  await Promise.all(clicks)
  assert.equal(h.requests.length, 1)
  assert.equal(h.store.getState().queueStatus, 'idle')
  const retry = h.store.getState().joinQueue()
  await new Promise((resolve) => setImmediate(resolve))
  release({ cs16ExecutablePath: '/games/hl' })
  await retry
  assert.equal(h.requests.length, 2)
})

for (const ready of [false, true]) {
  test('matchmaking waits for game files, ready=' + ready, async () => {
    const gate = Promise.withResolvers()
    const modes = []
    const h = await harness({ checkFiles: (mode) => { modes.push(mode); return gate.promise } })
    const request = h.store.getState().joinQueue()
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(modes, [h.store.getState().selectedMode])
    assert.equal(h.requests.length, 0)
    gate.resolve(ready)
    await request
    assert.equal(h.requests.length, Number(ready))
  })
}
