/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCatalogDownloadHold } from '../src/shared/catalog-download-hold.ts'

const settled = async (promise) => {
  let done = false
  void promise.then(() => (done = true))
  await new Promise((resolve) => setImmediate(resolve))
  return done
}

test('catalog downloads wait until every held match has ended', async () => {
  const hold = createCatalogDownloadHold()
  assert.equal(await settled(hold.whenFree()), true)

  hold.hold('one')
  hold.hold('one')
  hold.hold('two')
  const waiting = hold.whenFree()
  assert.equal(hold.held(), true)
  assert.equal(await settled(waiting), false)

  hold.release('one')
  assert.equal(await settled(waiting), false)
  hold.release('unknown')
  hold.release('two')
  assert.equal(await settled(waiting), true)
  assert.equal(hold.held(), false)
})

test('a match that never reports its end stops holding the catalog', async () => {
  const hold = createCatalogDownloadHold(5)
  hold.hold('lost')
  const waiting = hold.whenFree()
  assert.equal(await settled(waiting), false)
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.equal(await settled(waiting), true)
})
