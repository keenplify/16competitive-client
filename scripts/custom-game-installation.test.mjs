/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { createEarlyAssetSync } from '../src/shared/early-asset-sync.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { customGameInstallationHeaders } from '../src/web/custom-game-installation.ts'

test('custom rooms report a helper-selected 1.3 folder without uploading its path', async () => {
  assert.deepEqual(
    await customGameInstallationHeaders(async () => ({ cs13FolderPath: 'C:/private/game' })),
    { 'x-cs13-installed': 'true' }
  )
  assert.deepEqual(await customGameInstallationHeaders(async () => ({ cs13FolderPath: null })), {
    'x-cs13-installed': 'false'
  })
  assert.deepEqual(
    await customGameInstallationHeaders(async () => {
      throw new Error('offline')
    }),
    { 'x-cs13-installed': 'false' }
  )
})

test('browser create, join, update and polling send fresh installation readiness', async () => {
  let optedIn = true
  let reads = 0
  let folder = 'C:/private/game'
  const calls = []
  const switches = []
  let host = 'https://fixture.test'
  const window = { location: { origin: 'https://fixture.test' } }
  const source = ts.transpileModule(
    readFileSync(new URL('../src/web/browser-api.ts', import.meta.url), 'utf8'),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }
  ).outputText
  new Function('require', 'exports', 'window', 'localStorage', source)(
    (name) => {
      if (name === './diagnostic-reports') return { createWebDiagnosticReports: () => ({}) }
      if (name === '../shared/early-asset-sync') return { createEarlyAssetSync }
      if (name === '../shared/saved-games') return { createSavedGames: () => ({}) }
      if (name === './custom-game-installation') return { customGameInstallationHeaders }
      if (name === './local-play')
        return { preferredLocalLauncher: () => optedIn ? 'rust' : null,
          nativeHelperSettings: async () => { reads++; return { cs13FolderPath: folder } } }
      if (name === './browser-session')
        return {
          getWebSessionToken: () => 'fixture-account',
          requestJson: async (path, options) => {
            calls.push({ path, options })
            return { room: { id: 'room' } }
          }
        }
      if (name === './browser-matchmaking')
        return {
          browserMatchmakingApi: {
            getNodes: async () => [
              { id: 'node', available: true, publicApiUrl: host }
            ],
            getPreferences: async () => ({ selectedNodeId: 'node' })
          },
          navigateToNode: async (...args) => switches.push(args),
          browserPartyRealtime: {}
        }
      return {}
    },
    {},
    window,
    { getItem: () => null }
  )
  const api = window.api.customGames
  await api.create({ mode: 'cs13_3v3', mapId: 'de_dust2' })
  await api.join('room')
  assert.deepEqual(switches, [])
  host = 'https://ph.fixture.test'
  await api.create({ mode: 'cs13_3v3', mapId: 'de_dust2' })
  await api.join('room', undefined, host)
  assert.deepEqual(switches, [
    [host, 'node', 'custom'],
    [host, 'node', 'custom']
  ])
  await api.update('room', { mode: 'cs13_3v3' })
  await api.mine()
  for (const call of calls) {
    assert.equal(call.options.init.headers.get('x-cs13-installed'), 'true')
    assert.equal(JSON.stringify(call).includes('C:/private/game'), false)
  }
  optedIn = false
  const before = reads
  await api.mine()
  assert.equal(reads, before)
  assert.equal(calls.at(-1).options.init.headers.get('x-cs13-installed'), 'false')
  optedIn = true
  folder = null
  await api.mine()
  assert.equal(calls.at(-1).options.init.headers.get('x-cs13-installed'), 'false')
})

test('the regional handoff opens Play > Custom once, before rendering', async () => {
  const location = new URL('https://partner.test/?selectedNode=ph#custom-game')
  const compile = (name) =>
    ts.transpileModule(readFileSync(new URL('../src/web/' + name, import.meta.url), 'utf8'), {
      fileName: name,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX
      }
    }).outputText
  const boot = async () => {
    const session = {}
    const state = { page: 'lobby', playView: 'matchmaking' }
    const history = { replaceState: (_, __, url) => { location.href = new URL(url, location).href } }
    new Function('require', 'exports', 'window', 'history', 'localStorage', compile('browser-session.ts'))(
      () => ({ hasIncomingPartnerLogin: () => false }),
      session,
      { location },
      history,
      { getItem: () => null, setItem: () => {} }
    )
    await session.webHandoffReady
    new Function('require', 'exports', 'window', 'document', 'navigator', compile('start-app.tsx'))(
      (name) => name === './browser-session' ? session : {
        useNavigationStore: { getState: () => ({ navigate: (page) => { state.page = page } }) },
        useCustomGamesStore: { setState: (patch) => Object.assign(state, patch) },
        isMobileWeb: () => false,
        prepareMobileWeb: () => {},
        installDiagnosticLogCapture: () => {},
        installButtonSpotlight: () => {},
        createRoot: () => ({ render: () => {} }),
        jsx: () => null
      },
      {},
      { matchMedia: () => ({ matches: false }) },
      { getElementById: () => null },
      { userAgent: 'Desktop' }
    )
    return state
  }
  assert.deepEqual(await boot(), { page: 'play', playView: 'custom', playViewManuallySelected: true })
  assert.equal(location.href, 'https://partner.test/')
  assert.equal((await boot()).page, 'lobby')
})
