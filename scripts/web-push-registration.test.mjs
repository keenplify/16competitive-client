/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { create } from 'zustand'

const compile = (path) =>
  ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText

/** One browser whose subscription survives logins; the backend records it per session. */
function browser({ permission = 'granted', available = true, stalled = false } = {}) {
  const storage = new Map()
  const registered = new Set()
  const state = { session: 'first', subscription: null, permission, posts: 0 }
  const Notification = {
    get permission() {
      return state.permission
    }
  }
  const worker = {
    pushManager: {
      getSubscription: async () => state.subscription,
      subscribe: async () => {
        if (stalled) return new Promise(() => undefined)
        state.subscription = {
          endpoint: 'https://push.example/1',
          options: {},
          toJSON: () => ({ endpoint: 'https://push.example/1' }),
          unsubscribe: async () => {
            state.subscription = null
          }
        }
        return state.subscription
      }
    }
  }
  const requestJson = async (path, options) => {
    if (path.endsWith('/config')) return { available, publicKey: 'A'.repeat(87) }
    if (path.endsWith('/status')) return { enabled: registered.has(state.session) }
    if (options.init.method === 'DELETE') registered.clear()
    else {
      state.posts++
      registered.clear()
      registered.add(state.session)
    }
    return {}
  }
  const exports = {}
  new Function(
    'require',
    'exports',
    'window',
    'navigator',
    'Notification',
    'localStorage',
    'setTimeout',
    compile('../src/web/browser-push.ts')
  )(
    (name) =>
      name.endsWith('browser-session')
        ? { requestJson }
        : { partnerWorkerPath: () => '/sw.js', partnerBasePath: () => '/' },
    exports,
    { isSecureContext: true, PushManager: {}, Notification },
    {
      serviceWorker: {
        register: async () => worker,
        ready: Promise.resolve(worker),
        getRegistration: async () => worker
      }
    },
    Notification,
    {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key)
    },
    (callback, ms) => setTimeout(callback, stalled ? 5 : ms)
  )
  return { push: exports, state }
}

test('an allowed browser is registered without another prompt', async () => {
  const { push, state } = browser()
  assert.equal(await push.ensureBrowserPush('en'), true)
  assert.equal((await push.getBrowserPushStatus()).enabled, true)
  await push.ensureBrowserPush('en')
  assert.equal(state.posts, 1)
})

test('a new login registers the existing subscription again', async () => {
  const { push, state } = browser()
  await push.ensureBrowserPush('en')
  state.session = 'second'
  assert.equal((await push.getBrowserPushStatus()).enabled, false)
  assert.equal(await push.ensureBrowserPush('en'), true)
  assert.equal((await push.getBrowserPushStatus()).enabled, true)
})

test('alerts turned off in Settings stay off until turned on there', async () => {
  const { push, state } = browser()
  await push.enableBrowserPush('en')
  await push.disableBrowserPush()
  assert.equal(await push.ensureBrowserPush('en'), false)
  assert.equal(state.subscription, null)
  await push.enableBrowserPush('en')
  state.session = 'second'
  assert.equal(await push.ensureBrowserPush('en'), true)
})

test('missing permission or an unavailable service never registers', async () => {
  for (const options of [
    { permission: 'default' },
    { permission: 'denied' },
    { available: false }
  ]) {
    const { push, state } = browser(options)
    assert.equal(await push.ensureBrowserPush('en'), false)
    assert.equal(state.posts, 0)
  }
})

test('a stalled push service gives up instead of holding the queue', async () => {
  const { push } = browser({ stalled: true })
  await assert.rejects(push.ensureBrowserPush('en'), /PUSH_TIMEOUT/)
})

function queue(ensureBrowserPush) {
  const joins = []
  const exports = {}
  new Function(
    'require',
    'exports',
    'window',
    compile('../src/renderer/src/features/matchmaking/offline-queue-prompt.store.ts')
  )(
    (name) => {
      if (name === 'zustand') return { create }
      if (name.endsWith('web-runtime')) return { isWebRuntime: () => true, isMobileWeb: () => false }
      if (name.endsWith('browser-push')) return { ensureBrowserPush }
      if (name.endsWith('i18n/i18n'))
        return { useLanguageStore: { getState: () => ({ language: 'tl' }) } }
      if (name.endsWith('auth.store'))
        return { useAuthStore: { getState: () => ({ session: { player: { id: 'p' } } }) } }
      if (name.endsWith('matchmaking.store'))
        return {
          useMatchmakingStore: {
            getState: () => ({
              selectedMode: 'x',
              queueStatus: 'idle',
              joinQueue: async () => joins.push(1)
            })
          }
        }
      if (name.endsWith('shared/matchmaking')) return { isCs16RankedMode: () => true }
      return {}
    },
    exports,
    { api: { auth: { getDiscordNotifications: async () => ({ linked: false, available: true }) } } }
  )
  return { store: exports.useOfflineQueuePromptStore, joins }
}

test('queueing skips the popup once alerts are registered', async () => {
  const languages = []
  const { store, joins } = queue(async (language) => languages.push(language) > 0)
  await store.getState().requestQueue('p')
  assert.equal(store.getState().open, false)
  assert.equal(joins.length, 1)
  assert.deepEqual(languages, ['tl'])
})

test('queueing still shows the popup when registration is refused or fails', async () => {
  for (const ensure of [async () => false, async () => Promise.reject(new Error('PUSH'))]) {
    const { store, joins } = queue(ensure)
    await store.getState().requestQueue('p')
    assert.equal(store.getState().open, true)
    assert.equal(store.getState().checking, false)
    assert.equal(joins.length, 0)
  }
})
