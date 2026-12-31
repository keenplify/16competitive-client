/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { create } from 'zustand'

function harness(web, api, games = [], showToast = () => {}) {
  const exports = {}
  const source = ts.transpileModule(
    readFileSync(
      new URL('../src/renderer/src/features/settings/game-settings.store.ts', import.meta.url),
      'utf8'
    ),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
  ).outputText
  new Function('require', 'exports', 'window', 'performance', 'console', source)(
    (name) => {
      if (name.endsWith('game-availability')) return { configuredGames: async () => games }
      if (name === 'zustand') return { create }
      if (name === 'react-toastify')
        return {
          toast: {
            loading: () => 1,
            update: (_id, options) => showToast(options),
            error: (render) => showToast({ render, type: 'error' })
          }
        }
      if (name.endsWith('i18n/i18n'))
        return {
          translate: (_language, key) => key,
          useLanguageStore: { getState: () => ({ language: 'en' }) }
        }
      if (name.endsWith('web-runtime')) return { isWebRuntime: () => web, isMobileWeb: () => false }
      return { DEFAULT_CROSSHAIR: {}, DEFAULT_PLAYER_PING_KEY: 'G' }
    },
    exports,
    { api: { gameSettings: api }, setTimeout: (callback) => queueMicrotask(callback) },
    performance,
    { info: () => undefined, warn: () => undefined }
  )
  return exports.useGameSettingsStore
}
const settings = (folder = null) => ({
  cs16FolderPath: folder,
  cs16ExecutablePath: folder,
  setupCompleted: true,
  display: {},
  currentDisplayResolution: {},
  platform: 'linux'
})

test('web settings stay dismissible when helper has no installation', async () => {
  const store = harness(true, { get: async () => settings() })
  await store.getState().load()
  assert.equal(store.getState().requiresGameSetup, false)
  store.getState().promptToConfigureForMatch()
  assert.equal(store.getState().requiresGameSetup, false)
})

test('desktop still requires an installation', async () => {
  const store = harness(false, { get: async () => settings() })
  await store.getState().load()
  assert.equal(store.getState().requiresGameSetup, true)
})

test('a stale settings read cannot erase a newly selected folder', async () => {
  let finishLoad
  const store = harness(true, {
    get: () =>
      new Promise((resolve) => {
        finishLoad = resolve
      }),
    chooseFolder: async () => '/games/cs16',
    save: async (folder) => settings(folder)
  })
  const loading = store.getState().load()
  await store.getState().choose()
  finishLoad(settings())
  await loading
  assert.equal(store.getState().folderPath, '/games/cs16')
  assert.equal(store.getState().savedPath, '/games/cs16')
  assert.equal(store.getState().status, 'idle')
})

test('focus refresh cannot start another read during a picker or save', async () => {
  let reads = 0
  const store = harness(true, {
    get: async () => {
      reads++
      return settings()
    }
  })
  for (const status of ['loading', 'choosing', 'saving']) {
    store.setState({ status })
    await store.getState().load()
  }
  assert.equal(reads, 0)
})

test('a CS 1.3-only installation unlocks desktop setup', async () => {
  const store = harness(false, { get: async () => settings() }, ['cs13'])
  await store.getState().load()
  assert.equal(store.getState().requiresGameSetup, false)
  assert.equal(store.getState().savedPath, null)
})

test('legacy helper detection finishes when the launcher saves a verified managed copy', async () => {
  const detected = 'C:\\Games\\NextClient'
  const managed = 'C:\\Launcher\\games\\nextclient\\build'
  let unsubscribed = false
  const store = harness(false, {
    installNextClient: async () => {},
    onNextClientInstallProgress: () => () => {
      unsubscribed = true
    },
    detectNextClient: async () => detected,
    save: async (folder) => {
      assert.equal(folder, detected)
      return { ...settings(managed), platform: 'win32', nextClientDetected: true }
    }
  })
  store.setState({ platform: 'win32' })
  await store.getState().installNextClient()
  assert.equal(store.getState().status, 'idle')
  assert.equal(store.getState().nextClientInstallStatus, 'ready')
  assert.equal(store.getState().savedPath, managed)
  assert.equal(unsubscribed, true)
})

test('direct NextClient install selects the managed game without a detector or second save', async () => {
  const managed = 'C:\\Launcher\\games\\nextclient\\build'
  const store = harness(false, {
    installNextClient: async () => ({
      ...settings(managed),
      platform: 'win32',
      nextClientDetected: true
    }),
    onNextClientInstallProgress: () => () => {}
  })
  store.setState({ platform: 'win32', requiresGameSetup: true })
  await store.getState().installNextClient()
  assert.equal(store.getState().savedPath, managed)
  assert.equal(store.getState().nextClientInstallStatus, 'ready')
  assert.equal(store.getState().requiresGameSetup, false)
  assert.equal(store.getState().status, 'idle')
})

test('a late detector cannot replace a manually chosen installation', async () => {
  let finishDetection
  const store = harness(false, {
    detectNextClient: () =>
      new Promise((resolve) => {
        finishDetection = resolve
      }),
    chooseFolder: async () => '/games/manual',
    save: async (folder) => settings(folder)
  })
  const detecting = store.getState().detectNextClient()
  await store.getState().choose()
  finishDetection('/games/obsolete')
  assert.equal(await detecting, false)
  assert.equal(store.getState().savedPath, '/games/manual')
  assert.equal(store.getState().nextClientInstallStatus, 'idle')
})

test('an unverified installation never completes NextClient detection', async () => {
  const store = harness(false, {
    detectNextClient: async () => '/games/stock',
    save: async (folder) => ({ ...settings(folder), nextClientDetected: false })
  })
  assert.equal(await store.getState().detectNextClient(), false)
  assert.equal(store.getState().nextClientInstallStatus, 'error')
  assert.equal(store.getState().status, 'idle')
})

test('cancelling a direct install ignores its late response and resolves the pending toast', async () => {
  let complete
  const feedback = []
  const store = harness(
    false,
    {
      installNextClient: () =>
        new Promise((resolve) => {
          complete = resolve
        }),
      cancelNextClientInstall: async () => {},
      onNextClientInstallProgress: () => () => {}
    },
    [],
    (options) => feedback.push(options)
  )
  store.setState({ platform: 'win32' })
  const installing = store.getState().installNextClient()
  store.getState().cancelNextClientDetection()
  complete({ ...settings('/late'), nextClientDetected: true })
  await installing
  assert.equal(store.getState().savedPath, null)
  assert.equal(store.getState().nextClientInstallStatus, 'idle')
  assert.deepEqual(
    feedback.map(({ render, isLoading }) => [render, isLoading]),
    [['nextInstall.cancelled', false]]
  )
})

test('legacy helper times out with resolved error feedback when no installation appears', async () => {
  let attempts = 0
  const feedback = []
  const store = harness(
    true,
    {
      installNextClient: async () => {},
      detectNextClient: async () => {
        attempts++
        return null
      },
      onNextClientInstallProgress: () => () => {}
    },
    [],
    (options) => feedback.push(options)
  )
  store.setState({ platform: 'win32' })
  await store.getState().installNextClient()
  assert.equal(attempts, 200)
  assert.equal(store.getState().nextClientInstallStatus, 'error')
  assert.deepEqual(
    feedback.map(({ render, isLoading }) => [render, isLoading]),
    [['nextInstall.failed', false]]
  )
})
