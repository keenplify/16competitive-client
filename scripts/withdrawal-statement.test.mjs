/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import test from 'node:test'
import { parseWithdrawalOptions, parseWithdrawalResult } from '../src/shared/withdrawals.ts'

const base = { enabled: true, balancePCash: 110, pCashPerUsd: 100, channels: [], account: null }
const statement = {
  currency: 'PHP',
  balancePCash: 110,
  withdrawablePCash: 60,
  withdrawableMinor: 3000,
  groups: [
    {
      kind: 'TOP_UPS',
      pCash: 260,
      valueMinor: 13000,
      count: 2,
      entries: [
        { at: '2026-12-20T15:55:16.841Z', source: 'MANUAL_TOP_UP', pCash: 60, valueMinor: 3000 },
        { at: '2026-12-15T12:52:44.716Z', source: 'MANUAL_TOP_UP', pCash: 200, valueMinor: 10000 }
      ]
    },
    {
      kind: 'REWARDS',
      pCash: 50,
      valueMinor: 0,
      count: 1,
      entries: [
        { at: '2026-12-15T13:44:06.080Z', source: 'OPERATION_REWARD', pCash: 50, valueMinor: 0 }
      ]
    },
    {
      kind: 'WITHDRAWALS',
      pCash: -200,
      valueMinor: -10000,
      count: 1,
      entries: [
        {
          at: '2026-12-21T21:36:32.769Z',
          source: 'WITHDRAWAL_HOLD',
          pCash: -200,
          valueMinor: -10000
        }
      ]
    }
  ]
}

test('the withdrawable amount comes from the server and never exceeds the balance', () => {
  assert.equal(parseWithdrawalOptions({ ...base, withdrawablePCash: 60 }).withdrawablePCash, 60)
  assert.equal(parseWithdrawalOptions({ ...base, withdrawablePCash: 500 }).withdrawablePCash, 110)
  // A server that does not send the limit leaves the whole balance, as before.
  assert.equal(parseWithdrawalOptions(base).withdrawablePCash, 110)
  assert.equal(parseWithdrawalOptions({ ...base, balancePCash: -5 }).withdrawablePCash, 0)
  assert.throws(() => parseWithdrawalOptions({ ...base, withdrawablePCash: -1 }))
})

test('a wallet statement is optional, and a malformed one is refused', () => {
  assert.equal(parseWithdrawalOptions(base).statement, null)
  assert.deepEqual(parseWithdrawalOptions({ ...base, statement }).statement, statement)
  const broken = (change) => () =>
    parseWithdrawalOptions({ ...base, statement: { ...statement, ...change } })
  assert.throws(broken({ currency: 'pesos' }))
  assert.throws(broken({ groups: [{ ...statement.groups[0], kind: 'LOANS' }] }))
  assert.throws(broken({ groups: [statement.groups[0], statement.groups[0]] }))
  assert.throws(
    broken({
      groups: [
        { ...statement.groups[0], entries: [{ at: 'soon', source: 'X', pCash: 1, valueMinor: 1 }] }
      ]
    })
  )
})

test('a withdrawal result carries the new limit', () => {
  const payout = {
    id: 'a0aeee3f-d112-4543-9743-cdbff41e2ff8',
    amountUsdCents: 200,
    status: 'REQUESTED',
    channel: 'GCash',
    destination: 'GCash',
    reference: null,
    notes: null,
    createdAt: '2026-12-21T21:36:32.769Z',
    updatedAt: '2026-12-21T21:36:32.769Z'
  }
  const account = { channelId: 'a0aeee3f-d112-4543-9743-cdbff41e2ff8', details: {} }
  const result = parseWithdrawalResult({
    payout,
    account,
    balancePCash: 110,
    withdrawablePCash: 60
  })
  assert.equal(result.withdrawablePCash, 60)
})
