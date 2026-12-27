/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const { outputFiles } = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `export * from './src/renderer/src/features/matchmaking/helper-update-toast'
export { calls } from 'react-toastify'
export { webHelperTranslations } from './src/renderer/src/features/i18n/web-helper-translations'`
  },
  bundle: true,
  write: false,
  format: 'esm',
  plugins: [
    {
      name: 'fixture',
      setup(b) {
        b.onResolve({ filter: /^react-toastify$|i18n\/i18n$/ }, (args) => ({
          path: args.path,
          namespace: 'fixture'
        }))
        b.onLoad({ filter: /.*/, namespace: 'fixture' }, (args) => ({
          contents:
            args.path === 'react-toastify'
              ? `export const calls=[];let next=0;export const toast={
                  loading:(text,o)=>{calls.push(['loading',text,o.progress]);return ++next},
                  update:(id,o)=>calls.push(o.type?[o.type,o.render,o.isLoading]:['progress',o.progress]),
                  dismiss:()=>calls.push(['dismiss'])}`
              : `export const translate=(_,key)=>key;export const useLanguageStore={getState:()=>({language:'en'})}`
        }))
      }
    }
  ]
})
const { createHelperUpdateToast, highlightHelperUpdate, calls, webHelperTranslations } = await import(
  `data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`
)
const record = (run) => {
  calls.length = 0
  run(createHelperUpdateToast())
  return calls.slice()
}

test('an update shows one pending toast and then succeeds', () => {
  assert.deepEqual(
    record((update) => {
      update.observe({ verified: false, updating: false })
      update.observe({ verified: false, updating: true })
      assert.equal(update.isUpdating(), true)
      update.observe({ verified: false, updating: true })
      update.observe({ verified: true, updating: true })
      assert.equal(update.isUpdating(), false)
      update.timeOut()
      update.dismiss()
    }),
    [
      ['loading', 'webHelper.updating', 0],
      ['success', 'webHelper.updated', false]
    ]
  )
})

test('the bar follows the download, never moves back and never closes the toast itself', () => {
  assert.deepEqual(
    record((update) => {
      for (const updateProgress of [0, 40, 40, 25, 100])
        update.observe({ verified: false, updating: true, updateProgress })
      update.observe({ verified: true, updating: true, updateProgress: 100 })
    }),
    [
      ['loading', 'webHelper.updating', 0],
      ['progress', 0.4],
      ['progress', 0.99],
      ['success', 'webHelper.updated', false]
    ]
  )
})

test('join and create clicks flash the toast only while the helper updates', () => {
  const flashes = []
  globalThis.document = {
    querySelectorAll: (selector) => [
      { getAnimations: () => [], animate: () => flashes.push(selector) }
    ]
  }
  const updating = { verified: false, updating: true }
  for (const finish of [
    (update) => update.observe({ verified: true, updating: true }),
    (update) => update.observe({ verified: false, updating: false }),
    (update) => update.timeOut(),
    (update) => update.dismiss()
  ]) {
    const update = createHelperUpdateToast()
    assert.equal(highlightHelperUpdate(), false)
    update.observe(updating)
    assert.equal(highlightHelperUpdate(), true)
    finish(update)
    assert.equal(highlightHelperUpdate(), false)
  }
  assert.deepEqual(flashes, Array(4).fill('.web-helper-update-toast'))
  delete globalThis.document
})

test('a withdrawn update never claims success', () => {
  assert.deepEqual(
    record((update) => {
      update.observe({ verified: false, updating: true })
      update.observe({ verified: true, updating: false })
    }),
    [
      ['loading', 'webHelper.updating', 0],
      ['info', 'webHelper.updateSkipped', false]
    ]
  )
})

test('a pending toast is settled when the page stops waiting', () => {
  const updating = { verified: false, updating: true }
  assert.deepEqual(
    record((update) => {
      update.observe(updating)
      update.timeOut()
    })[1],
    ['error', 'webHelper.updateTimedOut', false]
  )
  assert.deepEqual(
    record((update) => {
      update.observe(updating)
      update.dismiss()
    })[1],
    ['dismiss']
  )
})

test('a helper without an update, or an older server, shows nothing', () => {
  assert.deepEqual(
    record((update) => {
      update.observe({ verified: false })
      update.observe({ verified: true })
      update.timeOut()
      update.dismiss()
    }),
    []
  )
})

test('every language has the update messages', () => {
  for (const [language, messages] of Object.entries(webHelperTranslations))
    for (const key of ['updating', 'updated', 'updateSkipped', 'updateTimedOut'])
      assert.ok(messages[`webHelper.${key}`], `${language} ${key}`)
})
