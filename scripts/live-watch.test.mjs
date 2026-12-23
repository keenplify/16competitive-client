/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  liveFeedPartUrl,
  liveFeedUrl,
  parseLiveGame,
  parseLiveGameStatus,
  parseLiveGames
} from '../src/shared/live-watch.ts'

const id = '11111111-1111-4111-8111-111111111111'
const game = { id, map: 'de_dust2', mode: '5v5', region: 'sea', startedAt: '2026-12-23T01:00:00.000Z', feedUrl: `https://sg.example.com/live-watch/${id}`, averageMmr: 1041.6 }
const api = 'https://api.example.com'
const trusted = (origin) => origin === 'https://sg.example.com'

test('a live game is read with its average MMR rounded', () => {
  assert.equal(parseLiveGame(game).averageMmr, 1042)
  assert.equal(parseLiveGame({ ...game, averageMmr: null }).averageMmr, null)
  assert.equal(parseLiveGame({ ...game, id: 'nope' }), null)
  assert.equal(parseLiveGame({ ...game, map: '../x' }), null)
  assert.equal(parseLiveGames({ delaySeconds: 300, games: [game, { id: 1 }] }).games.length, 1)
  assert.throws(() => parseLiveGames({}), /LIVE_WATCH_UNAVAILABLE/)
})

test('the feed is fetched only from the service, at the path of that match', () => {
  assert.equal(liveFeedPartUrl(game, 'demo', 4096, api, trusted).toString(), `https://sg.example.com/live-watch/${id}/demo?from=4096`)
  const bad = (feedUrl, from = 0, kind = 'demo') => assert.throws(() => liveFeedPartUrl({ id, feedUrl }, kind, from, api, trusted), /LIVE_WATCH_UNAVAILABLE/)
  bad(`https://evil.example.com/live-watch/${id}`)
  bad(`http://sg.example.com/live-watch/${id}`)
  bad(`https://user:pw@sg.example.com/live-watch/${id}`)
  bad(`https://sg.example.com/live-watch/${id}?x=1`)
  bad('https://sg.example.com/live-watch/22222222-2222-4222-8222-222222222222')
  bad(`https://sg.example.com/admin/${id}`)
  bad(game.feedUrl, -1)
  bad(game.feedUrl, 1.5)
  bad(game.feedUrl, 0, 'file')
  // The API the client already talks to may be plain HTTP in development.
  assert.ok(liveFeedPartUrl({ id, feedUrl: `http://localhost:3000/live-watch/${id}` }, 'hud', 0, 'http://localhost:3000', () => false))
})

test("a card's status keeps only a sane score and picture time", () => {
  assert.deepEqual(parseLiveGameStatus({ score: { ct: 7, t: 5, round: 13 }, shotAt: 1766400000000 }), {
    score: { ct: 7, t: 5, round: 13 },
    shotAt: 1766400000000
  })
  assert.deepEqual(parseLiveGameStatus({ score: { ct: -1, t: 5, round: 1 }, shotAt: 'x' }), { score: null, shotAt: null })
  assert.equal(parseLiveGameStatus(null), null)
})

test('the card status and picture follow the same address rules as the feed', () => {
  assert.equal(liveFeedUrl(game, 'shot', api, trusted).toString(), `https://sg.example.com/live-watch/${id}/shot`)
  assert.equal(liveFeedUrl(game, 'status', api, trusted).pathname, `/live-watch/${id}/status`)
  assert.throws(() => liveFeedUrl({ id, feedUrl: `https://evil.example.com/live-watch/${id}` }, 'shot', api, trusted), /LIVE_WATCH_UNAVAILABLE/)
  assert.throws(() => liveFeedUrl(game, '../x', api, trusted), /LIVE_WATCH_UNAVAILABLE/)
})
