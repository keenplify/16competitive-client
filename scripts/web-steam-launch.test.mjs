/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const connection = {
  host: '192.0.2.1',
  port: 27016,
  password: 'a'.repeat(22),
  manualToken: `m_${'b'.repeat(22)}`
}
const matchId = '426aaf31-e665-4cee-8bd5-56475ea5db38'

async function harness(requestJson = async () => connection, hosted = false, helper = false, platform = 'Linux', display = {}) {
  let token = 'test-session'
  const sessionListeners = new Set()
  const sockets = []
  class FakeSocket {
    static OPEN = 1
    readyState = 1
    handlers = {}
    sent = []
    constructor() {
      sockets.push(this)
    }
    addEventListener(name, fn) {
      this.handlers[name] = fn
    }
    send(value) {
      this.sent.push(JSON.parse(value))
    }
    close() {
      this.readyState = 3
    }
    message(value) {
      this.handlers.message?.({ data: JSON.stringify(value) })
    }
  }
  const stored = new Map()
  const copied = []
  const launches = []
  let reloads = 0
  const location = {
    origin: 'https://example.test',
    href: '',
    assign: (url) => { location.href = url },
    reload: () => {
      reloads++
    }
  }
  const context = vm.createContext({
    window: {
      ...display,
      location,
      setTimeout: () => 1,
      clearTimeout: () => {},
      setInterval: () => 1,
      clearInterval: () => {}
    },
    history: { replaceState: (_, __, hash) => { location.hash = hash } },
    WebSocket: FakeSocket,
    navigator: { language: 'en', platform, clipboard: { writeText: async text => copied.push(text) } },
    document: {
      querySelector: (selector) =>
        hosted && selector.includes('16c-api-origin')
          ? { content: 'https://api.example.com' }
          : null,
      title: 'Web Play',
      addEventListener: () => undefined
    },
    URL,
    sessionStorage: {
      setItem: (k, v) => stored.set(k, v),
      getItem: (k) => stored.get(k) ?? null,
      removeItem: (k) => stored.delete(k)
    },
    localStorage: {
      getItem: (k) => stored.get(k) ?? null,
      setItem: (k, v) => stored.set(k, v),
      removeItem: (k) => stored.delete(k)
    },
    console,
    encodeURIComponent
  })
  const modules = new Map()
  async function load(path) {
    path = new URL(path, import.meta.url).href
    if (modules.has(path)) return modules.get(path)
    let source = await readFile(new URL(path, import.meta.url), 'utf8')
    if (path.endsWith('browser-matchmaking.ts')) source += '\nexport { handleMessage };\n'
    const module = new vm.SourceTextModule(
      ts.transpileModule(source, {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext }
      }).outputText,
      { context, identifier: path }
    )
    modules.set(path, module)
    return module
  }
  const module = await load('../src/web/browser-matchmaking.ts')
  await module.link(async (name, parent) => {
      const path = parent.identifier
      if (name === './local-play' && helper) {
        const names = [
          'nativeHelperReadiness',
          'isNativeCompetitiveReady',
          'isNativeGameReady',
          'onNativeReadiness',
          'startNativeVoice',
          'nativeHelperSettings',
          'nativeHelperPresence',
          'createNativeHelperSetup',
          'waitForNativeHelperSetup',
          'cancelNativeHelperSetup',
          'cachedLocalLauncherStatus',
          'checkLocalLauncher',
          'launchWithLocalLauncher',
          'preferredLocalLauncher',
          'nativeProbeNodes'
        ]
        return new vm.SyntheticModule(
          names,
          function () {
            for (const key of names) this.setExport(key, () => undefined)
            this.setExport('preferredLocalLauncher', () => helper === true ? 'rust' : null)
            this.setExport('launchWithLocalLauncher', async (id, target) => {
              launches.push(helper === true ? id : { id, target })
            })
          },
          { context }
        )
      }
      if (!name.startsWith('.')) {
        const dependency = await import(name)
        return new vm.SyntheticModule(
          Object.keys(dependency),
          function () {
            for (const key of Object.keys(dependency)) this.setExport(key, dependency[key])
          },
          { context }
        )
      }
      if (name === './browser-session') {
        return new vm.SyntheticModule(
          ['requestJson', 'getWebSessionToken', 'currentApiOrigin', 'onWebSessionChange'],
          function () {
            this.setExport('requestJson', requestJson)
            this.setExport('currentApiOrigin', () => location.origin)
            this.setExport('getWebSessionToken', () => token)
            this.setExport('onWebSessionChange', (fn) => {
              sessionListeners.add(fn)
              return () => sessionListeners.delete(fn)
            })
          },
          { context }
        )
      }
      if (name.endsWith('/helper-update-toast')) {
        return new vm.SyntheticModule(
          ['createHelperUpdateToast'],
          function () {
            this.setExport('createHelperUpdateToast', () => ({
              observe: () => {},
              isUpdating: () => false,
              timeOut: () => {},
              dismiss: () => {}
            }))
          },
          { context }
        )
      }
      if (name.endsWith('.json')) {
        const data = JSON.parse(
          await readFile(new URL(name, new URL(path, import.meta.url)), 'utf8')
        )
        return new vm.SyntheticModule(
          ['default'],
          function () {
            this.setExport('default', data)
          },
          { context }
        )
      }
      const filename = name.endsWith('.ts') ? name : `${name}.ts`
      const dependency = new URL(filename, new URL(path, import.meta.url))
      return load(dependency.href)
    })
  await module.evaluate()
  await module.namespace.handleMessage({ type: 'match_found', matchId })
  await module.namespace.handleMessage({ type: 'match_connect', matchId, ...connection })
  return {
    api: module.namespace,
    location,
    stored,
    copied,
    launches,
    sockets,
    changeSession: (next) => {
      token = next
      for (const fn of sessionListeners) fn()
    },
    reloads: () => reloads
  }
}

test('copied CS 1.6 commands contain only connection credentials regardless of display width', async () => {
  for (const width of [1600, 1660]) {
    const { api, copied } = await harness(undefined, false, false, 'Windows', {
      screen: { width: width / 1.25 }, devicePixelRatio: 1.25
    })
    await api.browserMatchmakingApi.copyConnection(matchId)
    assert.deepEqual(copied, [`setinfo "_16c" "${connection.manualToken}"; password "${connection.password}"; connect ${connection.host}:${connection.port}`])
  }
})

function commands(uri) {
  assert.ok(uri.startsWith('steam://run/10//'))
  assert.ok(uri.endsWith('/'))
  return decodeURIComponent(uri.slice('steam://run/10//'.length, -1))
    .split('+')
    .map((command) => command.trim())
    .filter(Boolean)
}

// The installed Steam GoldSrc Cmd_StuffCmds_f concatenates argv and scans for
// either sign without respecting quoting. Model that parser, not split('+').
function steamStartupCommands(uri) {
  const raw = decodeURIComponent(uri.slice('steam://run/10//'.length, -1))
  return (raw.match(/\+[^+-]*/g) ?? []).map((command) => command.slice(1).trim())
}
function commandArgs(command) {
  return (command.match(/"[^"\n]*"|[^\s]+/g) ?? []).map((value) => value.replace(/^"|"$/g, ''))
}

test('Web Play preserves current credentials through Steam GoldSrc startup parsing', async () => {
  const { api, location } = await harness()
  await api.launchBrowserMatch()
  let password = 'previous-server-password',
    token = 'previous-match-token',
    frame = 0,
    connects = 0
  for (const command of steamStartupCommands(location.href)) {
    const [name, ...args] = commandArgs(command)
    if (name === 'wait') {
      frame++
      if (frame === 10) {
        password = 'startup-password'
        token = 'startup-token'
      }
    } else if (name === 'setinfo') {
      assert.equal(args[0], '_16c')
      token = args[1]
    } else if (name === 'password') password = args[0]
    else if (name === 'connect') {
      assert.equal(frame, 20)
      assert.equal(token, connection.manualToken)
      assert.equal(password, connection.password)
      assert.equal(args[0], `${connection.host}:${connection.port}`)
      connects++
    } else assert.fail(`Unexpected game command: ${name}`)
  }
  assert.equal(connects, 1)
})

test('manual Steam launch omits the retired card layout hint', async () => {
  const { api, location } = await harness(undefined, false, false, 'Windows', {
    screen: { width: 1536 }, devicePixelRatio: 1.25
  })
  await api.launchBrowserMatch()
  assert.ok(!commands(location.href).some(command => command.includes('_kcw')))
})

test('hyphenated live credentials never produce a truncated Steam connection', async () => {
  for (const legacy of [
    { ...connection, password: 'aaaa-bbbbbbbbbbbbbbbbbb' },
    { ...connection, password: '-' + 'a'.repeat(21) },
    { ...connection, manualToken: `m_${'b'.repeat(10)}-${'b'.repeat(11)}` },
    { ...connection, host: 'match-host.example.test' }
  ]) {
    const { api, location } = await harness(async () => legacy)
    await assert.rejects(api.launchBrowserMatch(), /WEB_STEAM_CREDENTIALS_UNSUPPORTED/)
    assert.equal(location.href, '')
  }
})

test('public FFA explicitly clears an old password before connecting', async () => {
  const { api, location } = await harness(async () => ({ ...connection, password: '' }))
  await api.launchBrowserMatch()
  const parsed = steamStartupCommands(location.href).map(commandArgs)
  assert.deepEqual(
    parsed.find((args) => args[0] === 'password'),
    ['password', '']
  )
  assert.equal(parsed.at(-1)[0], 'connect')
})

test('reconnect fetches fresh manual credentials instead of reusing the socket password', async () => {
  const requests = []
  const fresh = { ...connection, password: 'c'.repeat(32), manualToken: `m_${'d'.repeat(48)}` }
  const { api, location } = await harness(async (path, options) => {
    requests.push({ path, options })
    return requests.length === 1 ? connection : fresh
  })
  await api.launchBrowserMatch()
  await api.browserMatchmakingApi.reconnectGame()
  assert.equal(requests.length, 2)
  for (const { path, options } of requests) {
    assert.equal(path, `/matchmaking/matches/${matchId}/manual-connection`)
    assert.equal(options.authenticated, true)
    assert.equal(options.init.method, 'POST')
  }
  assert.ok(commands(location.href).includes(`password "${fresh.password}"`))
  assert.ok(commands(location.href).includes(`setinfo _16c ${fresh.manualToken}`))
})

test('invalid backend credentials never reach Steam', async () => {
  for (const invalid of [
    { ...connection, password: 'bad; quit' },
    { ...connection, manualToken: 'desktop-roster-token' },
    { ...connection, host: '192.0.2.1 +quit' },
    { ...connection, port: 70000 }
  ]) {
    const { api, location } = await harness(async () => invalid)
    await assert.rejects(api.launchBrowserMatch(), /Invalid manual connection response/)
    assert.equal(location.href, '')
  }
})

test('a late manual connection response cannot launch a different match', async () => {
  let respond
  const { api, location } = await harness(
    () =>
      new Promise((resolve) => {
        respond = resolve
      })
  )
  const launch = api.launchBrowserMatch()
  await api.handleMessage({ type: 'match_found', matchId: 'another-match' })
  respond(connection)
  await assert.rejects(launch, /This match is no longer available/)
  assert.equal(location.href, '')
})

test('partner region selection preserves its custom page and reloads with the chosen API', async () => {
  const h = await harness(async () => connection, true)
  await h.api.navigateToNode('https://warsaw.example.com', 'warsaw')
  assert.equal(h.location.href, '')
  assert.equal(h.reloads(), 1)
  assert.equal(h.stored.get('16competitive.web.partner-api-origin'), 'https://warsaw.example.com')
  assert.equal(h.stored.get('16competitive.web.selected-node'), 'warsaw')
})

test('switching hosts after a room action restores Custom Game only on the destination', async () => {
  const partner = await harness(undefined, true)
  await partner.api.navigateToNode('https://ph.example.com', 'ph', 'custom')
  assert.equal(partner.location.hash, '#custom-game')
  assert.equal(partner.reloads(), 1)
  assert.equal(partner.stored.get('16competitive.web.partner-api-origin'), 'https://ph.example.com')

  const standard = await harness(async () => ({ token: 'one-time' }))
  await standard.api.navigateToNode('https://ph.example.com', null, 'custom')
  const target = new URL(standard.location.href)
  assert.equal(target.hash, '#custom-game')
  assert.equal(target.searchParams.get('handoff'), 'one-time')
  assert.equal(target.searchParams.get('selectedNode'), 'automatic')

  const local = await harness(undefined, true)
  await local.api.navigateToNode(local.location.origin, 'local', 'custom')
  assert.equal(local.reloads(), 0)
  assert.equal(local.location.hash, undefined)
})

test('verified helper auto-launches a match once when connection is replayed', async () => {
  const h = await harness(async () => connection, false, true)
  assert.deepEqual(h.launches, [matchId])
  await h.api.handleMessage({ type: 'match_connect', matchId, ...connection })
  assert.deepEqual(h.launches, [matchId])
  assert.equal(h.stored.get('16competitive.web.auto-launched-match')?.startsWith(matchId), true)
})

test('verified helper automatically opens warmup once without replacing the ranked connection', async () => {
  const h = await harness(async () => connection, false, true)
  const warmupId = '426aaf31-e665-4cee-8bd5-56475ea5db39'
  await h.api.handleMessage({
    type: 'match_found',
    matchId: warmupId,
    mode: 'ffa',
    whileQueued: true
  })
  const event = { type: 'match_connect', matchId: warmupId, ...connection, whileQueued: true }
  await h.api.handleMessage(event)
  await h.api.handleMessage(event)
  assert.deepEqual(h.launches, [matchId, warmupId])
  await h.api.browserMatchmakingApi.reconnectGame(matchId)
  assert.deepEqual(h.launches, [matchId, warmupId, matchId])
})

test('a warmup connection without current admission does not automatically open the game', async () => {
  const h = await harness(async () => connection, false, true)
  await h.api.handleMessage({
    type: 'match_connect',
    matchId: '426aaf31-e665-4cee-8bd5-56475ea5db39',
    ...connection,
    whileQueued: true
  })
  assert.deepEqual(h.launches, [matchId])
})

test('warmup without a verified helper waits for the player to connect', async () => {
  const h = await harness()
  const warmupId = '426aaf31-e665-4cee-8bd5-56475ea5db39'
  await h.api.handleMessage({
    type: 'match_found',
    matchId: warmupId,
    mode: 'ffa',
    whileQueued: true
  })
  await h.api.handleMessage({
    type: 'match_connect',
    matchId: warmupId,
    ...connection,
    whileQueued: true
  })
  assert.equal(h.location.href, '')
  assert.deepEqual(h.launches, [])
  await h.api.browserMatchmakingApi.reconnectGame(warmupId)
  assert.ok(h.location.href.startsWith('steam://run/10//'))
})

test('account change drops old match admission and rejects late socket messages', async () => {
  const h = await harness(async () => connection, false, true)
  const connect = h.api.browserMatchmakingApi.connect()
  const oldSocket = h.sockets.at(-1)
  oldSocket.message({ type: 'connected' })
  oldSocket.message({ type: 'authenticated' })
  await connect
  h.changeSession('new-account-session')
  assert.equal(oldSocket.readyState, 3)
  await assert.rejects(h.api.launchBrowserMatch(matchId), /not ready|no longer/)
  const nextConnect = h.api.browserMatchmakingApi.connect()
  const nextSocket = h.sockets.at(-1)
  nextSocket.message({ type: 'connected' })
  assert.equal(nextSocket.sent.at(-1).token, 'new-account-session')
  oldSocket.message({ type: 'match_found', matchId })
  oldSocket.message({ type: 'match_connect', matchId, ...connection })
  oldSocket.handlers.close()
  nextSocket.message({ type: 'authenticated' })
  await nextConnect
  assert.deepEqual(h.launches, [matchId])
  await assert.rejects(h.api.launchBrowserMatch(matchId), /not ready|no longer/)
})

test('account switch during manual connection fetch cannot open Steam', async () => {
  let finish
  const h = await harness(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  const launching = h.api.launchBrowserMatch(matchId)
  h.changeSession('new-account-session')
  finish(connection)
  await assert.rejects(launching, /SESSION_CHANGED/)
  assert.equal(h.location.href, '')
})

test('Mac browser join uses the Electron protocol even before a helper check', async () => {
  const h = await harness(async () => connection, false, 'unchecked', 'MacIntel')
  assert.deepEqual(h.launches, [])
  await h.api.browserMatchmakingApi.reconnectGame(matchId)
  assert.deepEqual(h.launches, [{ id: matchId, target: 'electron' }])
})
