/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as helperBridgeMemory from '../src/web/helper-bridge-memory.ts'
import { LocalBridge } from '../src/web/local-bridge.ts'

/** The real tracker without its toasts; helper-update-toast.test.mjs covers those. */
const createHelperUpdateToast = () => {
  let updating = false
  return {
    observe: (status) => {
      updating = status.updating === true && status.verified !== true
    },
    isUpdating: () => updating,
    timeOut: () => {},
    dismiss: () => {}
  }
}

test('background helper reads cannot request device access before a handoff', async () => {
  const bridge = new LocalBridge()
  let calls = 0
  const original = globalThis.fetch
  globalThis.fetch = async () => {
    calls++
    return new Response('{}')
  }
  try {
    await assert.rejects(bridge.request('http://127.0.0.1:51000/settings', {}), /unavailable/)
    assert.equal(calls, 0)
    bridge.authorize()
    assert.equal((await bridge.request('http://127.0.0.1:51000/settings', {})).status, 200)
    assert.equal(calls, 1)
  } finally {
    globalThis.fetch = original
  }
})

test('blocked or dismissed device access stops background retries until reconnect', async () => {
  const bridge = new LocalBridge()
  let calls = 0
  const original = globalThis.fetch
  globalThis.fetch = async () => {
    calls++
    throw new TypeError('Failed to fetch')
  }
  try {
    bridge.authorize()
    await assert.rejects(bridge.request('http://127.0.0.1:51000/settings', {}), /Failed to fetch/)
    await assert.rejects(bridge.request('http://127.0.0.1:51000/settings', {}), /unavailable/)
    assert.equal(calls, 1)
    bridge.authorize()
    await assert.rejects(bridge.request('http://127.0.0.1:51000/settings', {}), /Failed to fetch/)
    assert.equal(calls, 2)
  } finally {
    globalThis.fetch = original
  }
})

test('closing the voice stream does not disable the shared settings bridge', async () => {
  const bridge = new LocalBridge()
  const controller = new AbortController()
  const original = globalThis.fetch
  globalThis.fetch = async (_url, init) => {
    if (init.signal) {
      controller.abort()
      throw new Error('Aborted')
    }
    return new Response('{}')
  }
  try {
    bridge.authorize()
    await assert.rejects(
      bridge.request('http://127.0.0.1:51000/settings', { signal: controller.signal })
    )
    assert.equal((await bridge.request('http://127.0.0.1:51000/settings', {})).status, 200)
  } finally {
    globalThis.fetch = original
  }
})

test('relaunch checks the live bridge and spends a new handoff only on the game', async () => {
  const { readFile } = await import('node:fs/promises')
  const { default: vm } = await import('node:vm')
  const { default: ts } = await import('typescript')
  const source = await readFile(new URL('../src/web/local-play.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source.replaceAll('import.meta.env.DEV', 'false'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  })
  const storage = new Map()
  const navigations = []
  let session = 'player-one'
  let challenges = 0
  let channel
  const api = {}
  const blocked = []
  const blockedStore = {
    show: (matchId) => blocked.push(['show', matchId]),
    clear: (matchId) => blocked.push(['clear', matchId])
  }
  const mocks = {
    '../renderer/src/features/matchmaking/helper-update-toast': { createHelperUpdateToast },
    '../renderer/src/features/matchmaking/helper-launch-blocked.store': {
      useHelperLaunchBlockedStore: { getState: () => blockedStore }
    },
    './local-bridge': { LocalBridge },
    './helper-bridge-memory': helperBridgeMemory,
    './native-readiness-requests': { NativeReadinessRequests: class {} },
    './browser-session': {
      currentApiOrigin: () => 'https://example.com',
      getWebSessionToken: () => session,
      requestJson: async (path) =>
        path.endsWith('/status')
          ? { verified: true, clientKind: 'rust', clientVersion: 'fingerprint' }
          : {
              token: String(++challenges).repeat(43),
              expiresAt: new Date(Date.now() + 60000).toISOString()
            }
    },
    '../shared/web-helper-link': {
      isMacWebPlay: () => false,
      webHelperCheckUrl: ({ localSettings }) => {
        channel = localSettings
        return 'check'
      },
      webHelperLaunchUrl: ({ handoff }) => 'launch-' + handoff[0]
    }
  }
  vm.runInNewContext(outputText, {
    exports: api,
    require: (name) => mocks[name] ?? {},
    crypto,
    __SIXTEEN_COMPETITIVE_HELPER_FINGERPRINT__: 'fingerprint',
    console,
    window: {
      setTimeout: (callback) => callback(),
      location: {
        origin: 'https://example.com',
        set href(value) {
          navigations.push(value)
        }
      }
    },
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    }
  })
  const requests = []
  let live = true
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    requests.push([url, init.headers.authorization, JSON.parse(init.body), init.redirect])
    return Response.json({ bridgeReady: live })
  }
  try {
    assert.equal(await api.checkLocalLauncher('rust'), 'rust')
    for (const match of ['competitive', 'custom']) {
      assert.equal(await api.checkLocalLauncher('rust'), 'rust')
      // Auto-launch and a simultaneous manual click must spend a single handoff.
      await Promise.all([api.launchWithLocalLauncher(match, 'rust'), api.launchWithLocalLauncher(match, 'rust')])
    }
    assert.deepEqual(navigations, ['check', 'launch-2', 'launch-3'])
    // The helper redeemed each launch handoff, so no blocked-launch notice is shown.
    await new Promise((resolve) => setTimeout(resolve, 10))
    assert.ok(blocked.length > 0)
    assert.ok(blocked.every(([action]) => action === 'clear'))
    assert.equal(requests.length, 2)
    for (const request of requests)
      assert.deepEqual(request, [
        `http://127.0.0.1:${channel.port}/settings`,
        `Bearer ${channel.token}`,
        { action: 'bridgeReady' },
        'error'
      ])
    live = false
    await api.checkLocalLauncher('rust')
    assert.equal(navigations.at(-1), 'check')
    session = 'player-two'
    live = true
    await api.checkLocalLauncher('rust')
    assert.equal(requests.length, 3)
    assert.equal(challenges, 5)
  } finally {
    globalThis.fetch = original
  }
})

/** Launches a match whose link is redeemed on the 30th status check, about 30 seconds later. */
async function lateLaunchEvents(statusFields = {}) {
  const { readFile } = await import('node:fs/promises')
  const { default: vm } = await import('node:vm')
  const { default: ts } = await import('typescript')
  const source = await readFile(new URL('../src/web/local-play.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source.replaceAll('import.meta.env.DEV', 'false'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  })
  let clock = 0
  let statusChecks = 0
  const events = []
  const store = {
    show: (matchId) => events.push(['show', matchId, clock]),
    clear: (matchId) => events.push(['clear', matchId ?? null, clock])
  }
  const api = {}
  vm.runInNewContext(outputText, {
    exports: api,
    require: (name) =>
      ({
        '../renderer/src/features/matchmaking/helper-update-toast': { createHelperUpdateToast },
        '../renderer/src/features/matchmaking/helper-launch-blocked.store': {
          useHelperLaunchBlockedStore: { getState: () => store }
        },
        './local-bridge': { LocalBridge },
        './helper-bridge-memory': helperBridgeMemory,
        './native-readiness-requests': { NativeReadinessRequests: class {} },
        './browser-session': {
          currentApiOrigin: () => 'https://example.com',
          getWebSessionToken: () => 'player-one',
          requestJson: async (path) =>
            path.endsWith('/status')
              ? { verified: ++statusChecks >= 30, ...statusFields }
              : { token: 'a'.repeat(43), expiresAt: new Date(Date.now() + 60000).toISOString() }
        },
        '../shared/web-helper-link': {
          isMacWebPlay: () => false,
          webHelperLaunchUrl: () => 'launch'
        }
      })[name] ?? {},
    crypto,
    Date: Object.assign(
      function FakeDate(...args) {
        return new Date(...args)
      },
      { now: () => clock, parse: Date.parse }
    ),
    __SIXTEEN_COMPETITIVE_HELPER_FINGERPRINT__: 'fingerprint',
    console,
    window: {
      setTimeout: (callback, ms) => {
        clock += ms
        callback()
      },
      location: {
        origin: 'https://example.com',
        set href(value) {
          void value
        }
      }
    },
    localStorage: { getItem: () => null, setItem: () => {} }
  })
  await api.launchWithLocalLauncher('match-1', 'rust')
  for (
    let i = 0;
    i < 100 && statusChecks < 30;
    i++
  )
    await new Promise((resolve) => setImmediate(resolve))
  return events
}

test('a launch the helper never redeems shows the blocked notice, and redeeming it later hides it', async () => {
  const events = await lateLaunchEvents()
  const firstShow = events.find(([action]) => action === 'show')
  assert.deepEqual(firstShow?.slice(0, 2), ['show', 'match-1'])
  assert.ok(firstShow[2] >= 15_000 && firstShow[2] < 17_000, `shown at ${firstShow[2]} ms`)
  // Once only: closing the notice must not bring it back a second later.
  assert.equal(events.filter(([action]) => action === 'show').length, 1)
  assert.deepEqual(events.at(-1).slice(0, 2), ['clear', 'match-1'])
})

test('a helper that is updating itself is not reported as blocked', async () => {
  const events = await lateLaunchEvents({ updating: true })
  assert.equal(events.filter(([action]) => action === 'show').length, 0)
  assert.deepEqual(events.at(-1).slice(0, 2), ['clear', 'match-1'])
})

test('a reloaded page reuses its helper connection, so the game link is the only app link', async () => {
  const { readFile } = await import('node:fs/promises')
  const { default: vm } = await import('node:vm')
  const { default: ts } = await import('typescript')
  const source = await readFile(new URL('../src/web/local-play.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source.replaceAll('import.meta.env.DEV', 'false'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  })
  // Both survive a reload of the tab; everything else in a page starts again.
  const local = new Map()
  const tab = new Map()
  const storeOf = (values) => ({
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key)
  })
  let session = 'player-one'
  let challenges = 0
  // One clock for the tab: a reload does not turn time back.
  let clock = 1_000
  const loadPage = () => {
    const page = { api: {}, navigations: [], shows: [], inputs: [] }
    vm.runInNewContext(outputText, {
      exports: page.api,
      require: (name) =>
        ({
          '../renderer/src/features/matchmaking/helper-update-toast': { createHelperUpdateToast },
          '../renderer/src/features/matchmaking/helper-launch-blocked.store': {
            useHelperLaunchBlockedStore: {
              getState: () => ({ show: () => page.shows.push(clock), clear: () => {} })
            }
          },
          './local-bridge': { LocalBridge },
          './helper-bridge-memory': helperBridgeMemory,
          './native-readiness-requests': { NativeReadinessRequests: class {} },
          './browser-session': {
            currentApiOrigin: () => 'https://example.com',
            getWebSessionToken: () => session,
            requestJson: async (path) =>
              path.endsWith('/status')
                ? page.redeem === false
                  ? { verified: false }
                  : { verified: true, clientKind: 'rust', clientVersion: 'fingerprint' }
                : {
                    token: String(++challenges % 10).repeat(43),
                    expiresAt: new Date(Date.now() + 60000).toISOString()
                  }
          },
          '../shared/web-helper-link': {
            isMacWebPlay: () => false,
            webHelperCheckUrl: ({ localSettings }) => {
              page.channel = localSettings
              return 'check'
            },
            webHelperLaunchUrl: () => 'launch'
          }
        })[name] ?? {},
      crypto,
      console,
      Date: Object.assign(
        function FakeDate(...args) {
          return new Date(...args)
        },
        { now: () => clock, parse: Date.parse }
      ),
      __SIXTEEN_COMPETITIVE_HELPER_FINGERPRINT__: 'fingerprint',
      window: {
        addEventListener: (type, listener) => page.inputs.push(listener),
        sessionStorage: storeOf(tab),
        setTimeout: (callback, ms) => {
          clock += ms
          callback()
        },
        location: {
          origin: 'https://example.com',
          set href(value) {
            page.navigations.push(value)
          }
        }
      },
      localStorage: storeOf(local)
    })
    return page
  }
  // The page hashes its session on another thread, so wait for the result itself:
  // a busy machine needs longer than any fixed number of turns.
  const settle = async (ready) => {
    const deadline = Date.now() + 5_000
    while (!ready() && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 5))
    for (let i = 0; i < 50; i++) await new Promise((resolve) => setImmediate(resolve))
  }
  const requests = []
  let live = true
  const original = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    requests.push([url, init.headers.authorization])
    if (!live) throw new TypeError('Failed to fetch')
    return Response.json({ bridgeReady: true })
  }
  try {
    const first = loadPage()
    assert.equal(await first.api.checkLocalLauncher('rust'), 'rust')
    assert.deepEqual(first.navigations, ['check'])
    await settle(() => tab.size === 1)
    assert.equal(tab.size, 1, 'the verified connection is kept for the tab')
    assert.ok(![...tab.values()].some((value) => value.includes('player-one')))

    // The match moved the player to another region: the page reloads with no click.
    const reloaded = loadPage()
    assert.equal(await reloaded.api.checkLocalLauncher('rust'), 'rust')
    assert.deepEqual(reloaded.navigations, [], 'no helper check link after the reload')
    assert.ok(requests.length > 0)
    for (const request of requests)
      assert.deepEqual(request, [
        `http://127.0.0.1:${first.channel.port}/settings`,
        `Bearer ${first.channel.token}`
      ])
    await reloaded.api.launchWithLocalLauncher('match-1', 'rust')
    assert.deepEqual(reloaded.navigations, ['launch'], 'the game link is the first app link')

    // Another account in the same tab must check the helper itself.
    session = 'player-two'
    const kept = [...tab.values()][0]
    const other = loadPage()
    assert.equal(await other.api.checkLocalLauncher('rust'), 'rust')
    assert.deepEqual(other.navigations, ['check'])
    await settle(() => tab.size === 1 && [...tab.values()][0] !== kept)

    // The helper has exited: the reload falls back to a check link, and the game
    // link that follows without a click is offered as a retry early.
    live = false
    const stale = loadPage()
    stale.redeem = false
    void stale.api.checkLocalLauncher('rust')
    await settle(() => stale.navigations.length > 0)
    assert.deepEqual(stale.navigations, ['check'])
    const before = clock
    await stale.api.launchWithLocalLauncher('match-2', 'rust')
    await settle(() => stale.shows.length > 0)
    assert.equal(stale.navigations.at(-1), 'launch')
    assert.equal(stale.shows.length, 1)
    const shownAfter = stale.shows[0] - before
    assert.ok(shownAfter >= 6_000 && shownAfter < 15_000, `shown after ${shownAfter} ms`)
  } finally {
    globalThis.fetch = original
  }
})
