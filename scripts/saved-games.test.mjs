/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import test from 'node:test'
import { createSavedGames, withSavedGames } from '../src/shared/saved-games.ts'

const account = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const game = (n, day) => ({
  id: `${n}1111111-1111-4111-8111-111111111111`,
  map: 'de_dust',
  mode: 'cs13-5v5',
  region: 'ph',
  completedAt: `2026-12-${day}T10:00:00.000Z`,
  score: { teamA: 30, teamB: 29 },
  averageMmr: null,
  topPlayer: 'someone',
  feedUrl: null
})
const bytes = (...values) => new Uint8Array(values).buffer

/** A device that holds the recordings in `ids`. */
const device = (ids = []) => {
  const details = new Map()
  const pictures = new Map()
  return {
    demos: new Set(ids),
    details,
    pictures,
    storage: {
      ids: async function () {
        return [...this.owner.demos]
      },
      readDetails: async (_, id) => JSON.parse(details.get(id) ?? 'null'),
      writeDetails: async (_, id, value) => void details.set(id, JSON.stringify(value)),
      readPictures: async (_, id) => pictures.get(id) ?? [],
      writePicture: async (_, id, slot, picture) => {
        const kept = pictures.get(id) ?? []
        kept[slot] = picture
        pictures.set(id, kept)
      }
    }
  }
}
const setup = (ids, page = async () => ({ games: [], next: null })) => {
  const held = device(ids)
  held.storage.owner = held
  return { held, saved: createSavedGames(held.storage, page) }
}

test('a replay that was opened keeps its match and picture on this device', async () => {
  const { held, saved } = setup()
  const match = game(1, 20)
  await saved.seen(account, [match, game(2, 21)])
  await saved.seenPicture(account, match.id, bytes(1, 2, 3))
  // Only looked at in the list: nothing is written.
  assert.equal(held.details.size + held.pictures.size, 0)
  held.demos.add(match.id)
  await saved.saved(account, match.id)
  // The app starts again, long after the service dropped the match.
  const later = createSavedGames(held.storage, async () => ({ games: [], next: null }))
  assert.deepEqual(await later.games(account), [match])
  assert.deepEqual(
    new Uint8Array(await later.picture(account, match.id)),
    new Uint8Array([1, 2, 3])
  )
  assert.deepEqual(await later.games(null), [])
  assert.equal(await later.picture(account, game(2, 21).id), null)
})

test('up to five different pictures of a saved match are kept', async () => {
  const match = game(1, 20)
  const { held, saved } = setup([match.id])
  for (const value of [1, 1, 2, 3, 4, 5, 6])
    await saved.seenPicture(account, match.id, bytes(value))
  assert.deepEqual(
    held.pictures.get(match.id).map((picture) => new Uint8Array(picture)[0]),
    [1, 2, 3, 4, 5]
  )
})

test('a replay saved without its details gets them from the list, asked for once', async () => {
  const match = game(1, 18)
  const gone = game(9, 10)
  const asked = []
  const { saved } = setup([match.id, gone.id], async (before) => {
    asked.push(before)
    return before === null
      ? { games: [game(2, 21)], next: '2026-12-21T10:00:00.000Z' }
      : { games: [match], next: null }
  })
  assert.deepEqual(await saved.games(account), [])
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(await saved.games(account), [match])
  assert.deepEqual(asked, [null, '2026-12-21T10:00:00.000Z'])
})

test('details that are damaged or of another match are left out', async () => {
  const match = game(1, 20)
  const { held, saved } = setup([match.id])
  held.details.set(match.id, JSON.stringify(game(2, 20)))
  assert.deepEqual(await saved.games(account), [])
  held.details.set(match.id, '{broken')
  assert.deepEqual(await saved.games(account), [])
})

test('saved matches the service no longer lists stay in the list, in order', () => {
  const [a, b, c, old] = [game(1, 23), game(2, 22), game(3, 21), game(4, 10)]
  const ids = (list) => list.map((entry) => entry.id[0]).join('')
  // Nothing has arrived yet, so nothing can move when it does.
  assert.equal(ids(withSavedGames([], undefined, [old])), '')
  // An older saved match may still come with a later row.
  assert.equal(ids(withSavedGames([a, c], c.completedAt, [b, old])), '123')
  // The end of the list, or a list that could not be loaded.
  assert.equal(ids(withSavedGames([a, c], null, [a, b, old])), '1234')
  assert.equal(ids(withSavedGames([], null, [old])), '4')
})
