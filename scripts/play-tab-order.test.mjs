import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PLAY_TAB_IDS,
  defaultPlayTabOrder,
  movePlayTab,
  parsePlayTabOrder,
  placePlayTab,
  resolvePlayTabOrder,
  sortPlayTabs
} from '../src/renderer/src/features/matchmaking/play-tab-order.ts'

test('the default Play tab order is Competitive, Legacy 1.3, Custom Game, then the other tabs', () => {
  assert.deepEqual(defaultPlayTabOrder(), [
    'competitive',
    'cs13',
    'custom',
    'partner',
    'winter_ffa',
    'ffa',
    'arena'
  ])
})

test('the Legacy 1.3 community keeps Legacy 1.3 first', () => {
  assert.deepEqual(defaultPlayTabOrder({ legacyFirst: true }), [
    'cs13',
    'competitive',
    'custom',
    'partner',
    'winter_ffa',
    'ffa',
    'arena'
  ])
})

test("a community's mode order places its tabs first, then the built-in order", () => {
  assert.deepEqual(defaultPlayTabOrder({ modeOrder: ['arena', 'cs13_3v3', '5v5'] }), [
    'arena',
    'cs13',
    'competitive',
    'custom',
    'partner',
    'winter_ffa',
    'ffa'
  ])
  // A tab takes the earliest position of any mode it offers; both FFA tabs share FFA.
  assert.deepEqual(defaultPlayTabOrder({ modeOrder: ['ffa', 'unrated'] }).slice(0, 4), [
    'winter_ffa',
    'ffa',
    'competitive',
    'cs13'
  ])
  assert.deepEqual(defaultPlayTabOrder({ modeOrder: ['casual'] }), defaultPlayTabOrder())
  assert.deepEqual(
    defaultPlayTabOrder({ legacyFirst: true, modeOrder: ['arena'] }).slice(0, 3),
    ['cs13', 'arena', 'competitive']
  )
})

test('a saved order wins; unknown and repeated IDs are dropped; missing tabs follow the default', () => {
  assert.deepEqual(parsePlayTabOrder(['arena', 'pub', 'arena', 3, 'custom']), ['arena', 'custom'])
  assert.equal(parsePlayTabOrder(['nope']), undefined)
  assert.equal(parsePlayTabOrder('arena'), undefined)
  const fallback = defaultPlayTabOrder({ modeOrder: ['ffa'] })
  assert.deepEqual(resolvePlayTabOrder(['arena', 'custom'], fallback), [
    'arena',
    'custom',
    'winter_ffa',
    'ffa',
    'competitive',
    'cs13',
    'partner'
  ])
  assert.deepEqual(resolvePlayTabOrder(undefined, fallback), fallback)
  assert.deepEqual([...resolvePlayTabOrder(['custom'], fallback)].sort(), [...PLAY_TAB_IDS].sort())
})

test('shown tabs are sorted by the order', () => {
  const items = [{ value: 'partner' }, { value: 'competitive' }, { value: 'custom' }]
  assert.deepEqual(
    sortPlayTabs(items, ['custom', 'competitive', 'partner']).map((item) => item.value),
    ['custom', 'competitive', 'partner']
  )
})

test('moving a tab skips hidden tabs and keeps them in place', () => {
  const order = ['competitive', 'custom', 'partner', 'winter_ffa', 'ffa', 'arena', 'cs13']
  const visible = ['competitive', 'custom', 'arena']
  assert.deepEqual(movePlayTab(order, visible, 'arena', -1), [
    'competitive',
    'arena',
    'custom',
    'partner',
    'winter_ffa',
    'ffa',
    'cs13'
  ])
  assert.deepEqual(movePlayTab(order, visible, 'competitive', -1), order)
  assert.deepEqual(movePlayTab(order, visible, 'competitive', 1).slice(0, 2), [
    'custom',
    'competitive'
  ])
})

test('dropping a tab onto another puts it in that place', () => {
  const order = ['competitive', 'custom', 'partner', 'arena']
  assert.deepEqual(placePlayTab(order, 'arena', 'competitive'), [
    'arena',
    'competitive',
    'custom',
    'partner'
  ])
  assert.deepEqual(placePlayTab(order, 'competitive', 'partner'), [
    'custom',
    'partner',
    'competitive',
    'arena'
  ])
  assert.deepEqual(placePlayTab(order, 'custom', 'custom'), order)
})
