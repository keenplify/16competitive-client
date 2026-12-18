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

test('a saved MR12 room choice from before its retirement loads as MR15', async () => {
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
