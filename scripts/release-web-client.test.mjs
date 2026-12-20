/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { entryScript, parseLiveDirs } from './release-web-client.mjs'

test('only running batch folders are repointed', () => {
  const output = [
    '/root/.cache/16competitive/batch-1c8cc130/source',
    '/root/.cache/16competitive/batch-1c8cc130/ph-source',
    '/root/.cache/16competitive/batch-1c8cc130/source',
    '/root',
    '/root/16competitive',
    '/root/.cache/16competitive/batch-1c8cc130/source/../../x',
    '/root/.cache/16competitive/batch-ZZ/source',
    ''
  ].join('\n')
  assert.deepEqual(parseLiveDirs(output), [
    '/root/.cache/16competitive/batch-1c8cc130/source',
    '/root/.cache/16competitive/batch-1c8cc130/ph-source'
  ])
})

test('the served entry script identifies the deployed build', () => {
  assert.equal(
    entryScript('<script type="module" src="./assets/index-BDRaDeRZ.js"></script>'),
    'index-BDRaDeRZ.js'
  )
  assert.equal(entryScript('<html>landing page</html>'), null)
})

test('web releases no longer deploy through the old production checkout', () => {
  const source = readFileSync(new URL('./release-web-client.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /prepare-deployment-checkout|git pull/)
  assert.match(source, /web-client-dist\.new/)
})
