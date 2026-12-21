import { test } from 'node:test'
import assert from 'node:assert/strict'
import { modeFormat } from '../src/shared/round-format.ts'

test('race to 30 swaps when either team reaches 15 wins and has no overtime', () => {
  for (const mode of ['unrated', 'cs13_3v3'])
    assert.deepEqual(modeFormat(mode, { halfRounds: 30 }), {
      kind: 'halves',
      halfRounds: 15,
      roundsToWin: 30,
      overtimeHalfRounds: 0,
      pickupsOnly: false,
      race: true
    })
  assert.equal(modeFormat('unrated', { halfRounds: 12 }).roundsToWin, 13)
  assert.equal(modeFormat('unrated').race, false)
  assert.equal(modeFormat('arena', { halfRounds: 30 }).roundsToWin, 9)
})

test('a saved MR12 room choice from before its retirement loads as the plain room', async () => {
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value))
  }
  const { savedRoomSettings } =
    await import('../src/renderer/src/features/matchmaking/room-freeze-time-preference.ts')
  for (const [saved, expected] of [
    ['unrated_mr12', 'unrated'],
    ['cs13_3v3_mr12', 'cs13_3v3'],
    ['unrated_race30', 'unrated_race30']
  ]) {
    store.set('16competitive.custom-room.settings.p1', JSON.stringify({ mode: saved }))
    assert.equal(savedRoomSettings('p1').mode, expected)
  }
})

test('matchmaking and plain custom rooms are MR12', () => {
  for (const mode of ['3v3', '5v5', 'unrated', 'cs13_3v3', 'cs13_1v1'])
    assert.deepEqual(modeFormat(mode), {
      kind: 'halves',
      halfRounds: 12,
      roundsToWin: 13,
      overtimeHalfRounds: 3,
      pickupsOnly: false,
      race: false
    })
  for (const mode of ['unrated', 'cs13_3v3']) {
    const room = modeFormat(mode, { halfRounds: 15 })
    assert.equal(room.halfRounds, 12)
    assert.equal(room.roundsToWin, 13)
    assert.equal(room.overtimeHalfRounds, 3)
  }
})

test('Legacy 1.3 race to 5 is first to 5 with no side switch or overtime', () => {
  for (const mode of ['cs13_3v3', 'cs13_1v1'])
    assert.deepEqual(modeFormat(mode, { halfRounds: 5 }), { kind: 'firstTo', roundsToWin: 5 })
  // CS 1.6 rooms have no race to 5 and keep their plain format.
  assert.equal(modeFormat('unrated', { halfRounds: 5 }).kind, 'halves')
})
