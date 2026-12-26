/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  AppLinkBudget,
  HELPER_MEMORY_MS,
  forgetHelper,
  recallHelper,
  rememberHelper,
  sessionFingerprint
} from '../src/web/helper-bridge-memory.ts'
import { LocalBridge } from '../src/web/local-bridge.ts'

const memoryStore = () => {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
    values
  }
}
const origin = 'https://play.example'
const now = 1_800_000_000_000
const helper = async (overrides = {}) => ({
  fingerprint: await sessionFingerprint('session-a'),
  version: 'a'.repeat(64),
  until: now + 60_000,
  channel: { port: 50123, token: 'ab'.repeat(32), origin },
  ...overrides
})

test('a reload recalls the helper connection its tab verified', async () => {
  const store = memoryStore()
  const saved = await helper()
  rememberHelper(store, saved)
  assert.deepEqual(recallHelper(store, origin, now), saved)
  assert.notEqual(saved.fingerprint, await sessionFingerprint('session-b'))
  assert.ok(![...store.values.values()].some((value) => value.includes('session-a')))
  forgetHelper(store)
  assert.equal(recallHelper(store, origin, now), null)
})

test('expired, foreign-origin and malformed records are not recalled', async () => {
  const store = memoryStore()
  const cases = [
    await helper({ until: now }),
    await helper({ until: now + HELPER_MEMORY_MS + 1 }),
    await helper({
      channel: { port: 50123, token: 'ab'.repeat(32), origin: 'https://other.example' }
    }),
    await helper({ channel: { port: 80, token: 'ab'.repeat(32), origin } }),
    await helper({ channel: { port: 50123, token: 'short', origin } }),
    await helper({ fingerprint: 'nope' }),
    await helper({ version: '' })
  ]
  for (const value of cases) {
    rememberHelper(store, value)
    assert.equal(recallHelper(store, origin, now), null)
  }
  store.setItem('16competitive.web.helper-bridge', '{not json')
  assert.equal(recallHelper(store, origin, now), null)
})

test('the bridge reopens after a reload only when the helper still answers', async () => {
  const original = globalThis.fetch
  const channel = { port: 50123, token: 'ab'.repeat(32) }
  try {
    globalThis.fetch = async () => new Response('{"bridgeReady":true}')
    const running = new LocalBridge()
    assert.equal(await running.resume(channel), true)
    assert.equal(running.isAuthorized(), true)

    globalThis.fetch = async () => {
      throw new TypeError('Failed to fetch')
    }
    const gone = new LocalBridge()
    assert.equal(await gone.resume(channel), false)
    assert.equal(gone.isAuthorized(), false)

    globalThis.fetch = async () => new Response('{}')
    const stranger = new LocalBridge()
    assert.equal(await stranger.resume(channel), false)
    assert.equal(stranger.isAuthorized(), false)
  } finally {
    globalThis.fetch = original
  }
})

test('a second app link without a click in between is expected to be dropped', () => {
  const links = new AppLinkBudget()
  links.noteInput(10)
  assert.equal(links.open(20), false, 'first link after a click opens')
  assert.equal(links.open(30), true, 'helper check then game start, no click: dropped')
  links.noteInput(40)
  assert.equal(links.open(50), false, 'a click allows the next link')
  // A reloaded page that reuses its helper connection opens only the game link.
  assert.equal(new AppLinkBudget().open(5), false)
})
