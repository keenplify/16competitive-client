import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CUSTOM_GAME_MODES,
  CUSTOM_GAMES_LIST_PATH,
  isCustomGameMode,
  isCustomRoundFormat,
  maxTeamCapacity,
  roomHalfRoundsOf
} from '../src/shared/custom-games.ts'
import { isCs16RankedMode } from '../src/shared/matchmaking.ts'
import { modeFormat } from '../src/shared/round-format.ts'
import {
  roomHalfRounds,
  roomModeChoice,
  roomModeChoices,
  supportsChoice
} from '../src/renderer/src/features/matchmaking/winter-ffa-label.ts'

test('2v2 is a custom room mode and never a ranked queue', () => {
  assert.ok(CUSTOM_GAME_MODES.includes('2v2'))
  assert.ok(isCustomGameMode('2v2'))
  assert.equal(isCs16RankedMode('2v2'), false)
})

test('2v2 plays MR8 with MR3 overtime, also when the room reports the plain format value', () => {
  assert.ok(isCustomRoundFormat('mr8'))
  const halfRounds = roomHalfRoundsOf({ halfRounds: 15, roundFormat: 'mr8' })
  for (const options of [{}, { halfRounds }])
    assert.deepEqual(modeFormat('2v2', options), {
      kind: 'halves',
      halfRounds: 8,
      roundsToWin: 9,
      overtimeHalfRounds: 3,
      pickupsOnly: false,
      race: false
    })
})

test('2v2 has one choice in the picker, sends no format and uses only 2v2 maps', () => {
  assert.deepEqual(roomModeChoices(['2v2'], []), ['2v2'])
  assert.equal(roomModeChoice('2v2', 'de_dust2', 15), '2v2')
  assert.equal(roomHalfRounds('2v2'), undefined)
  assert.equal(supportsChoice({ id: 'de_whistle', customModes: ['2v2'] }, '2v2'), true)
  assert.equal(supportsChoice({ id: 'de_dust2', customModes: ['unrated'] }, '2v2'), false)
})

test('a 2v2 side holds two seats, other modes eight', () => {
  assert.equal(maxTeamCapacity('2v2'), 2)
  assert.equal(maxTeamCapacity('unrated'), 8)
})

test('the room list asks for 2v2 rooms, which the backend hides from older launchers', () => {
  assert.equal(CUSTOM_GAMES_LIST_PATH, '/custom-games?modes=2v2')
})
