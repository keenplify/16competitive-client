/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import * as jsx from 'react/jsx-runtime'
import { createStore } from 'zustand/vanilla'
import { gameForMode } from '../src/shared/game-version.ts'

const source = ts.transpileModule(
  readFileSync(
    new URL('../src/renderer/src/features/skins/asset-download-gate.tsx', import.meta.url),
    'utf8'
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX
    }
  }
).outputText

function harness() {
  const checks = []
  const api = {}
  let view, listener
  let toastCount = 0
  let autoClose = false
  let now = 0
  const player = { id: 'one' }
  const toast = Object.assign(
    (element, options) => {
      assert.equal(options.autoClose, false)
      toastCount++
      view = element.type
      return 1
    },
    {
      dismiss: () => {
        view = null
      },
      update: (id, options) => {
        assert.equal(id, 1)
        assert.equal(options.delay, 0)
        autoClose = options.autoClose
      }
    }
  )
  const modules = {
    'react/jsx-runtime': jsx,
    'react-toastify': { toast },
    zustand: {
      create: (init) => {
        const store = createStore(init)
        return Object.assign(() => store.getState(), store)
      }
    },
    '../../../../shared/game-version': { gameForMode },
    '../auth/auth.store': { useAuthStore: { getState: () => ({ session: { player } }) } },
    '../i18n/i18n': { useTranslation: () => ({ t: (key) => key }) }
  }
  const gameSettings = {
    onAssetSyncProgress: (fn) => {
      listener = fn
      return () => {
        listener = null
      }
    },
    syncAssets: (mode, game) => {
      const task = Promise.withResolvers()
      checks.push({ mode, game, ...task })
      return task.promise
    }
  }
  vm.runInNewContext(source, {
    require: (id) => modules[id],
    Date: { now: () => now },
    exports: api,
    window: { api: { gameSettings } }
  })
  const find = (type, text) => {
    function visit(node) {
      if (Array.isArray(node)) return node.map(visit).find(Boolean)
      if (!node?.props) return
      if (node.type === type && (!text || node.props.children === text)) return node.props
      return visit(node.props.children)
    }
    return visit(view())
  }
  return {
    ...api,
    toastCount: () => toastCount,
    autoClose: () => autoClose,
    advance: (ms) => {
      now += ms
    },
    checks,
    player,
    find,
    progress: (p) => listener(p),
    closed: () => !view && !listener
  }
}

test('a stale ready event and repeated clicks cannot unlock a live verification', async () => {
  const h = harness()
  const first = h.waitForGameFiles('cs13_3v3')
  h.progress({ status: 'syncing', completedFiles: 2, totalFiles: 5 })
  assert.equal(h.find('progress').value, 2)
  assert.equal(h.find('progress').max, 5)
  h.progress({ status: 'ready', completedFiles: 5, totalFiles: 5 })
  assert.equal(await h.waitForGameFiles('unrated'), false)
  assert.equal(h.checks.length, 1)
  assert.equal(h.checks[0].game, 'cs13')
  h.checks[0].resolve()
  assert.equal(await first, true)
  assert.ok(h.closed())
})

test('a failed verification waits for Retry and a second successful check', async () => {
  const h = harness()
  const first = h.waitForGameFiles('unrated')
  h.checks[0].reject(new Error('network'))
  await new Promise(setImmediate)
  assert.ok(h.checkingGameFiles())
  assert.equal(h.find('button', 'customRoom.cancel'), undefined)
  h.find('button', 'webHelper.retry').onClick()
  await new Promise(setImmediate)
  assert.equal(h.checks[1].game, 'cs16')
  h.checks[1].resolve()
  assert.equal(await first, true)
  assert.ok(h.closed())
})

test('the download has no buttons and an account switch stops the pending join', async () => {
  const h = harness()
  const first = h.waitForGameFiles('unrated')
  assert.equal(h.find('button'), undefined)
  h.player.id = 'two'
  h.checks[0].resolve()
  assert.equal(await first, false)
  assert.ok(h.closed())
})

test('background resource downloads and repeated lobby clicks use a single live toast', async () => {
  const h = harness()
  h.showResourceProgress({ status: 'syncing', completedFiles: 1, totalFiles: 9 })
  h.showResourceProgress({ status: 'syncing', completedFiles: 3, totalFiles: 9, downloaded: true })
  const join = h.waitForGameFiles('unrated')
  assert.equal(h.find('progress').value, 3)
  for (let i = 0; i < 5; i++) assert.equal(await h.waitForGameFiles('unrated'), false)
  h.progress({ status: 'syncing', completedFiles: 7, totalFiles: 9 })
  assert.equal(h.find('progress').value, 7)
  assert.equal(h.toastCount(), 1)
  assert.equal(h.checks.length, 1)
  h.checks[0].resolve()
  assert.equal(await join, false)
  assert.equal(h.find('progress').value, 9)
  assert.equal(h.find('strong').children, 'Download complete')
  assert.equal(h.checkingGameFiles(), false)
  const next = h.waitForGameFiles('unrated')
  h.checks[1].resolve()
  assert.equal(await next, true)
  assert.ok(h.closed())
})

test('a player away during a download sees completion until their next click', async () => {
  const h = harness()
  const first = h.waitForGameFiles('unrated')
  h.progress({ status: 'syncing', completedFiles: 3, totalFiles: 8, currentFile: 'v.mdl' })
  h.checks[0].resolve()
  assert.equal(await first, false)
  h.advance(30 * 60_000)
  assert.equal(h.find('strong').children, 'Download complete')
  assert.equal(h.find('progress').value, 8)
  assert.equal(h.toastCount(), 1)
  const next = h.waitForGameFiles('unrated')
  h.checks[1].resolve()
  assert.equal(await next, true)
  assert.ok(h.closed())
})

test('a slow cache check proceeds without announcing a download', async () => {
  const h = harness()
  const join = h.waitForGameFiles('unrated')
  h.advance(60_000)
  h.checks[0].resolve()
  assert.equal(await join, true)
  assert.ok(h.closed())
})

test('a background download finishes in place and stays dismissible', () => {
  const h = harness()
  const ready = { status: 'ready', downloaded: true, completedFiles: 3, totalFiles: 3 }
  h.showResourceProgress(ready)
  assert.equal(h.toastCount(), 0)
  h.showResourceProgress({ status: 'syncing', completedFiles: 2, totalFiles: 3 })
  h.showResourceProgress(ready)
  assert.equal(h.toastCount(), 1)
  assert.equal(h.find('strong').children, 'Download complete')
  h.find('button', 'Dismiss').onClick()
  assert.ok(h.closed())
  h.showResourceProgress(ready)
  assert.equal(h.toastCount(), 1)
  assert.ok(h.closed())
})

test('a finished download hides itself, but a new download or check stays open', async () => {
  const h = harness()
  const syncing = { status: 'syncing', completedFiles: 1, totalFiles: 3, downloaded: true }
  const ready = { status: 'ready', downloaded: true, completedFiles: 3, totalFiles: 3 }
  h.showResourceProgress(syncing)
  assert.equal(h.autoClose(), false)
  h.showResourceProgress(ready)
  assert.equal(h.autoClose(), 4_000)
  h.showResourceProgress(syncing)
  assert.equal(h.autoClose(), false)
  h.showResourceProgress(ready)
  assert.equal(h.autoClose(), 4_000)
  const join = h.waitForGameFiles('unrated')
  assert.equal(h.autoClose(), false)
  h.checks[0].resolve()
  assert.equal(await join, true)
  assert.ok(h.closed())
})

test('repeated background cache checks never produce a completion toast', () => {
  const h = harness()
  for (let i = 0; i < 3; i++) {
    h.showResourceProgress({ status: 'syncing', completedFiles: 0, totalFiles: 2138 })
    h.showResourceProgress({ status: 'ready', completedFiles: 2138, totalFiles: 2138 })
    assert.ok(h.closed())
  }
})

test('a transfer between Helper polls still asks for a fresh click', async () => {
  const h = harness()
  const join = h.waitForGameFiles('cs13_3v3')
  h.progress({ status: 'ready', downloaded: true, completedFiles: 4, totalFiles: 4 })
  h.checks[0].resolve()
  assert.equal(await join, false)
  assert.equal(h.find('strong').children, 'Download complete')
})

test('clicks during a background download only highlight it, until it ends, fails or stalls', () => {
  const h = harness()
  const syncing = { status: 'syncing', completedFiles: 1, totalFiles: 9 }
  assert.equal(h.highlightActiveDownload(), false)
  // Checking files that are already there does not hold a join back.
  h.showResourceProgress(syncing)
  assert.equal(h.highlightActiveDownload(), false)
  h.showResourceProgress({ ...syncing, downloaded: true })
  assert.equal(h.highlightActiveDownload(), true)
  assert.equal(h.checks.length, 0)
  h.advance(60_000)
  assert.equal(h.highlightActiveDownload(), false)
  h.showResourceProgress({ ...syncing, completedFiles: 2, downloaded: true })
  assert.equal(h.highlightActiveDownload(), true)
  h.showResourceProgress({ ...syncing, status: 'error' })
  assert.equal(h.highlightActiveDownload(), false)
  h.showResourceProgress({ ...syncing, completedFiles: 3, downloaded: true })
  h.showResourceProgress({ status: 'ready', downloaded: true, completedFiles: 9, totalFiles: 9 })
  assert.equal(h.highlightActiveDownload(), false)
})
