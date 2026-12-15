import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  isQueueLeftReason,
  queueLeftNoticeKey,
  queueLeftReasonForErrorCode
} from '../src/shared/queue-left-reason.ts'

test('the launcher accepts every reason the server can give for ending a search', () => {
  assert.equal(isQueueLeftReason('ADMIN_REMOVED'), true)
  assert.equal(isQueueLeftReason('OFFLINE_EXPIRED'), true)
  assert.equal(isQueueLeftReason('SOMETHING_ELSE'), false)
  assert.equal(isQueueLeftReason(undefined), false)
})

test('an offline expiry is explained, and a player who left by choice sees nothing', () => {
  assert.equal(queueLeftNoticeKey(undefined), null)
  assert.equal(queueLeftNoticeKey('ADMIN_REMOVED'), 'matchmaking.adminRemoved')
  assert.equal(queueLeftNoticeKey('OFFLINE_EXPIRED'), 'matchmaking.offlineExpired')
  assert.equal(queueLeftNoticeKey('OFFLINE_EXPIRED', true), 'matchmaking.offlineExpiredRequeued')
  assert.equal(queueLeftNoticeKey('ADMIN_REMOVED', true), 'matchmaking.adminRemoved')
})

test('late notices for a player who is searching again map to the same reasons', () => {
  assert.equal(queueLeftReasonForErrorCode('ADMIN_QUEUE_REMOVED'), 'ADMIN_REMOVED')
  assert.equal(queueLeftReasonForErrorCode('QUEUE_OFFLINE_EXPIRED'), 'OFFLINE_EXPIRED')
  assert.equal(queueLeftReasonForErrorCode('NOT_QUEUED'), null)
})

test('every language explains an offline expiry', () => {
  const source = readFileSync(
    new URL('../src/renderer/src/features/i18n/queue-warmup-translations.ts', import.meta.url),
    'utf8'
  )
  const languages = source.match(/^ {2}[a-z]{2}: \{$/gm) ?? []
  assert.equal(languages.length, 8)
  for (const key of ['matchmaking.offlineExpired', 'matchmaking.offlineExpiredRequeued'])
    assert.equal(source.split(`'${key}':`).length - 1, languages.length, key)
})
