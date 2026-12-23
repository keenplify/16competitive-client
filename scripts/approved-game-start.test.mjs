import assert from 'node:assert/strict'
import test from 'node:test'
import { canStartWithApproval, needsApproval } from '../src/main/game/approved-game-start.ts'

test('only a Windows access refusal asks for approval', () => {
  assert.equal(needsApproval(Object.assign(new Error('spawn'), { code: 'EACCES' }), 'win32'), true)
  assert.equal(needsApproval(Object.assign(new Error('spawn'), { code: 'ENOENT' }), 'win32'), false)
  assert.equal(needsApproval(Object.assign(new Error('spawn'), { code: 'EACCES' }), 'linux'), false)
  assert.equal(needsApproval(null, 'win32'), false)
})

test('only plain game arguments are passed to an approved start', () => {
  assert.equal(
    canStartWithApproval(['-game', 'cstrk13', '-console', '+playdemo', '16c_review_ab12_cd34']),
    true
  )
  assert.equal(canStartWithApproval([]), false)
  for (const bad of ['two words', 'a"b', "a'b", 'a;b', 'a`b', 'a$b', 'a\nb', ''])
    assert.equal(canStartWithApproval(['+playdemo', bad]), false, bad)
})
