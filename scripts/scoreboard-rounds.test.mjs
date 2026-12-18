import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  scoreboardRounds,
  lossBonusSegments,
  currentSideWinner,
  scoreByHalf,
  targetRoundMarkers
} from './scoreboard-rounds.ts'

test('keeps regulation separate from overtime', () => {
  const state = scoreboardRounds(24, 12, 13)
  assert.equal(state.overtime, false)
  assert.equal(state.total, 24)
  assert.equal(state.label, 'ROUND 24 / 24')
})

test('shows overtime immediately at the tied regulation transition', () => {
  const state = scoreboardRounds(24, 12, 16)
  assert.equal(state.label, 'OVERTIME 1 · ROUND 1 / 6')
  assert.equal(state.start, 24)
  assert.equal(state.half, 3)
  assert.match(state.details, /WIN 4 OF 6.*FIRST TO 16.*SWAP AFTER 3/)
})

test('shows the last overtime round and starts a fresh block after another tie', () => {
  assert.equal(scoreboardRounds(30, 12, 16).label, 'OVERTIME 1 · ROUND 6 / 6')
  const second = scoreboardRounds(31, 12, 19)
  assert.equal(second.label, 'OVERTIME 2 · ROUND 1 / 6')
  assert.equal(second.start, 30)
  assert.match(second.details, /FIRST TO 19/)
  assert.equal(scoreboardRounds(38, 12, 22).current, 2)
})

test('supports shorter regulation formats and excludes deathmatch', () => {
  assert.equal(scoreboardRounds(17, 8, 12).label, 'OVERTIME 1 · ROUND 1 / 6')
  assert.equal(scoreboardRounds(30, 0, 90).overtime, false)
})

test('loss bonus bars cover all five tiers and unknown older feeds', () => {
  assert.deepEqual([null, 1400, 1900, 2400, 2900, 3000].map(lossBonusSegments), [0, 1, 2, 3, 4, 5])
})

test('marks the future target round for the nearest winner throughout the match', () => {
  assert.deepEqual(targetRoundMarkers(0, 13, 0, 0), { ct: 12, t: 12 })
  assert.deepEqual(targetRoundMarkers(5, 9, 1, 4), { ct: -1, t: 9 })
  assert.deepEqual(targetRoundMarkers(24, 16, 12, 12), { ct: 27, t: 27 })
  assert.deepEqual(targetRoundMarkers(20, 13, 11, 9), { ct: 21, t: -1 })
  assert.deepEqual(targetRoundMarkers(21, 13, 11, 11), { ct: 22, t: 22 })
  assert.deepEqual(targetRoundMarkers(22, 13, 12, 11), { ct: 22, t: -1 })
  assert.deepEqual(targetRoundMarkers(23, 13, 13, 10), { ct: -1, t: -1 })
})

test('round winners follow their team across regulation and overtime side swaps', () => {
  assert.equal(currentSideWinner('C', 0, 12, 12), 'T')
  assert.equal(currentSideWinner('C', 24, 27, 12), 'T')
  assert.equal(currentSideWinner('C', 24, 30, 12), 'T')
  assert.equal(currentSideWinner('T', 27, 30, 12), 'T')
})

test('half breakdown counts current teams rather than historical physical sides', () => {
  assert.deepEqual(scoreByHalf('C'.repeat(12) + 'T'.repeat(12) + 'CCT', 12, 26), [
    { label: '1st', ct: 0, t: 12 },
    { label: '2nd', ct: 0, t: 12 },
    { label: 'OT', ct: 2, t: 1 }
  ])
})

test('Arena displays its deciding seventeenth round without overtime', () => {
  const state = scoreboardRounds(17, 8, 9, 3, true)
  assert.equal(state.total, 17)
  assert.equal(state.current, 17)
  assert.equal(state.overtime, false)
  assert.equal(state.label, 'ROUND 17 / 17')
  const splits = scoreByHalf('C'.repeat(8) + 'T'.repeat(9), 8, 16, 3, true, true)
  assert.deepEqual(splits.slice(0, 2), [
    { label: '1st', ct: 0, t: 8 },
    { label: '2nd', ct: 0, t: 9 }
  ])
})

test('Race to 30 uses the first 15 wins and never swaps a second time', () => {
  const first = 'CT'.repeat(8) + 'C'.repeat(7)
  assert.equal(scoreboardRounds(29, 30, 30, 3, false, 'CT'.repeat(14)).half, 59)
  assert.equal(scoreboardRounds(16, 30, 30, 3, false, 'T'.repeat(15)).half, 15)
  const history = first + 'C'.repeat(21) + 'T'.repeat(15)
  const phase = scoreboardRounds(59, 30, 30, 3, false, history)
  assert.equal(phase.half, 23)
  assert.equal(phase.total, 59)
  assert.equal(phase.overtime, false)
  assert.deepEqual(scoreByHalf(history, phase.half, 58, 0, true), [
    { label: '1st', ct: 8, t: 15 },
    { label: '2nd', ct: 21, t: 15 },
    { label: 'OT', ct: 0, t: 0 }
  ])
})
