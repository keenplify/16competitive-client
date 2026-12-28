import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publicLiveMatch } from '../src/web/public-live-route.ts'
const id = '0c341127-5473-421d-b1e3-399ac33b5aa6'
test('only the public live UUID route enters the anonymous spectator shell', () => {
  assert.equal(publicLiveMatch(`/pwa/live/${id}`), id)
  assert.equal(publicLiveMatch(`/pwa/live/${id}/`), id)
  for (const path of ['/pwa/', '/pwa/live/123', `/pwa/live/${id}/demo`, `/pwa/live/${id}?api=https://evil.test`])
    assert.equal(publicLiveMatch(path), null)
})
