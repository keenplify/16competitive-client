/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  defaultRoomName,
  initialRoomName,
  roomNameToRemember
} from '../src/renderer/src/features/matchmaking/room-default-name.ts'

const t = (key, { username }) =>
  key === 'customGames.defaultNameS' ? `${username}' room` : `${username}'s room`

test('a new room is named after its owner', () => {
  assert.equal(defaultRoomName('hydroJ', t), "hydroJ's room")
  assert.equal(defaultRoomName('boss', t), "boss' room")
  assert.equal(defaultRoomName('LQS', t), "LQS' room")
  const long = defaultRoomName('x'.repeat(64), t)
  assert.equal(long.length, 48)
  assert.ok(long.endsWith("'s room"))
})

test('a name the owner chose persists; the old and new defaults do not', () => {
  assert.equal(initialRoomName('Friday scrim', "a's room"), 'Friday scrim')
  assert.equal(initialRoomName('Custom Game', "a's room"), "a's room")
  assert.equal(initialRoomName(undefined, "a's room"), "a's room")
  assert.equal(roomNameToRemember('Friday scrim', "a's room"), 'Friday scrim')
  assert.equal(roomNameToRemember("a's room", "a's room"), undefined)
})
