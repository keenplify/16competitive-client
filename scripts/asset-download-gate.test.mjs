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
  const player = { id: 'one' }
  const toast = Object.assign(
    (element) => {
      toastCount++
      view = element.type
      return 1
    },
    {
      dismiss: () => {
        view = null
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
  h.find('button', 'webHelper.retry').onClick()
  await new Promise(setImmediate)
  assert.equal(h.checks[1].game, 'cs16')
  h.checks[1].resolve()
  assert.equal(await first, true)
  assert.ok(h.closed())
})

test('cancel and account switches never continue the pending join', async () => {
  const h = harness()
  const first = h.waitForGameFiles('unrated')
  h.find('button', 'customRoom.cancel').onClick()
  assert.equal(await first, false)
  h.checks[0].resolve()
  const second = h.waitForGameFiles('unrated')
  h.player.id = 'two'
  h.checks[1].resolve()
  assert.equal(await second, false)
  assert.ok(h.closed())
})

test('background resource downloads and repeated lobby clicks use a single live toast', async () => {
  const h = harness()
  h.showResourceProgress({ status: 'syncing', completedFiles: 1, totalFiles: 9 })
  h.showResourceProgress({ status: 'syncing', completedFiles: 3, totalFiles: 9 })
  const join = h.waitForGameFiles('unrated')
  assert.equal(h.find('progress').value, 3)
  for (let i = 0; i < 5; i++) assert.equal(await h.waitForGameFiles('unrated'), false)
  h.progress({ status: 'syncing', completedFiles: 7, totalFiles: 9 })
  assert.equal(h.find('progress').value, 7)
  assert.equal(h.toastCount(), 1)
  assert.equal(h.checks.length, 1)
  h.checks[0].resolve()
  assert.equal(await join, true)
  assert.ok(h.closed())
})
