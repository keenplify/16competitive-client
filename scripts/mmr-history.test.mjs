import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  isMmrHistoryPlayerIds,
  mmrHistoryExportPath,
  mmrHistoryFile,
  mmrHistoryPath,
  mmrHistoryRangeProblem,
  parseMmrHistory,
  recentMmrHistoryRange
} from '../src/shared/mmr-history.ts'

const id = '11111111-1111-4111-8111-111111111111'
const entry = {
  playerId: id,
  username: 'ace',
  flagCountryCode: 'PH',
  startMmr: 1000,
  endMmr: 1040,
  change: 40,
  changes: 5
}

test('a period must be real days, in order, and at most 366 days', () => {
  assert.equal(mmrHistoryRangeProblem({ from: '2026-12-01', to: '2026-12-21' }), null)
  assert.equal(mmrHistoryRangeProblem({ from: '2026-12-21', to: '2026-12-21' }), null)
  assert.equal(mmrHistoryRangeProblem({ from: '2025-12-21', to: '2026-12-21' }), null)
  assert.equal(mmrHistoryRangeProblem({ from: '2025-12-20', to: '2026-12-21' }), 'length')
  assert.equal(mmrHistoryRangeProblem({ from: '2026-12-21', to: '2026-12-01' }), 'order')
  for (const bad of [
    null,
    {},
    { from: '', to: '2026-12-21' },
    { from: '2026-02-30', to: '2026-03-05' },
    { from: '2026-12-01&x=1', to: '2026-12-21' }
  ])
    assert.equal(mmrHistoryRangeProblem(bad), 'invalid')
})

test('the default period is the last 30 UTC days', () => {
  assert.deepEqual(recentMmrHistoryRange(Date.parse('2026-12-21T23:59:00Z')), {
    from: '2026-11-22',
    to: '2026-12-21'
  })
  assert.equal(mmrHistoryRangeProblem(recentMmrHistoryRange(Date.now())), null)
})

test('requests carry only validated dates and player ids', () => {
  const range = { from: '2026-12-01', to: '2026-12-21' }
  assert.equal(
    mmrHistoryPath(range, [id]),
    `/leaderboard/mmr-history?from=2026-12-01&to=2026-12-21&playerIds=${id}`
  )
  assert.equal(
    mmrHistoryExportPath(range),
    '/leaderboard/mmr-history/export?from=2026-12-01&to=2026-12-21'
  )
  assert.equal(isMmrHistoryPlayerIds([id]), true)
  assert.equal(isMmrHistoryPlayerIds([]), false)
  assert.equal(isMmrHistoryPlayerIds([`${id}&admin=1`]), false)
  assert.equal(isMmrHistoryPlayerIds(Array.from({ length: 21 }, () => id)), false)
})

test('a server summary is accepted only when every row is well formed', () => {
  assert.deepEqual(parseMmrHistory({ players: [{ ...entry, email: 'private@example.test' }] }), [
    entry
  ])
  assert.deepEqual(parseMmrHistory({ players: [] }), [])
  for (const bad of [
    null,
    {},
    { players: [{ ...entry, playerId: 'x' }] },
    { players: [{ ...entry, change: '40' }] },
    { players: [{ ...entry, flagCountryCode: 'ph' }] },
    { players: [{ ...entry, username: '' }] }
  ])
    assert.throws(() => parseMmrHistory(bad))
})

test('a download must be a ZIP-based workbook and is named after its period', () => {
  const range = { from: '2026-12-01', to: '2026-12-21' }
  const file = mmrHistoryFile(range, new Uint8Array([0x50, 0x4b, 3, 4, 0]))
  assert.equal(file.fileName, 'mmr-history-2026-12-01-2026-12-21.xlsx')
  assert.throws(() => mmrHistoryFile(range, new TextEncoder().encode('{"error":"RATE_LIMITED"}')))
  assert.throws(() => mmrHistoryFile(range, new Uint8Array(0)))
})

test('only an explicit yes from the backend shows the MMR history controls', async () => {
  const { parseMmrHistoryAccess } = await import('../src/shared/mmr-history.ts')
  assert.equal(parseMmrHistoryAccess({ allowed: true }), true)
  for (const value of [{ allowed: false }, { allowed: 'true' }, {}, null, 'yes', undefined]) {
    assert.equal(parseMmrHistoryAccess(value), false)
  }
})
