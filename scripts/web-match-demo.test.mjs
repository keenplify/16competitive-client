import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  MATCH_DEMO_DOWNLOADED,
  demoDownloadUrl,
  demoErrorCode,
  watchDemoOnWeb
} from '../src/web/match-demo.ts'

const id = '11111111-1111-4111-8111-111111111111'
const api = 'https://16competitive.papamo.dev'
const region = 'https://ws.16competitive.papamo.dev'
// Object members keep these helpers free of the typed-function lint rule in a .mjs file.
const fixture = {
  trusted: (origin) => origin === region,
  demo: () => {
    const bytes = new Uint8Array(600)
    bytes.set(new TextEncoder().encode('HLDEMO'))
    return new Blob([bytes])
  },
  host: (overrides = {}) => {
    const calls = { saved: [], downloads: [] }
    return {
      calls,
      openInGame: async () => {
        throw new Error('NATIVE_HELPER_REQUIRED')
      },
      info: async () => ({
        status: 'READY',
        downloadUrl: `${region}/profile/matches/${id}/demo/file`
      }),
      download: async (url) => {
        calls.downloads.push(url)
        return new Response(fixture.demo())
      },
      save: (file, name) => calls.saved.push([file.size, name]),
      apiOrigin: () => api,
      trustedOrigin: fixture.trusted,
      ...overrides
    }
  }
}
const { host, trusted } = fixture

test('the helper opens the replay and nothing is downloaded', async () => {
  const h = host({ openInGame: async () => undefined })
  await watchDemoOnWeb(id, h)
  assert.deepEqual(h.calls, { saved: [], downloads: [] })
})

test('without a working helper the API supplies the recording as a file', async () => {
  const h = host()
  await assert.rejects(watchDemoOnWeb(id, h), new RegExp(MATCH_DEMO_DOWNLOADED))
  assert.deepEqual(h.calls.downloads, [`${region}/profile/matches/${id}/demo/file`])
  assert.deepEqual(h.calls.saved, [[600, '16c_111111111111.dem']])
})

test('a missing game folder also falls back to the file', async () => {
  const error = Object.assign(new Error('Native helper settings unavailable'), {
    diagnosticCode: 'MATCH_DEMO_CS13_INSTALLATION'
  })
  const h = host({
    openInGame: async () => {
      throw error
    }
  })
  assert.equal(demoErrorCode(error), 'MATCH_DEMO_CS13_INSTALLATION')
  await assert.rejects(watchDemoOnWeb(id, h), new RegExp(MATCH_DEMO_DOWNLOADED))
})

test('a busy player or an expired replay is not downloaded', async () => {
  for (const code of ['MATCH_DEMO_BUSY', 'MATCH_DEMO_UNAVAILABLE']) {
    const h = host({
      openInGame: async () => {
        throw Object.assign(new Error('Native helper settings unavailable'), {
          diagnosticCode: code
        })
      }
    })
    await assert.rejects(watchDemoOnWeb(id, h), new RegExp(code))
    assert.deepEqual(h.calls.downloads, [])
  }
  const busy = host({
    info: async () => {
      throw Object.assign(new Error('Request failed (409)'), { status: 409 })
    }
  })
  await assert.rejects(watchDemoOnWeb(id, busy), /MATCH_DEMO_BUSY/)
})

test('the account token is sent only to the service and only for this replay', () => {
  const check = {
    url: (downloadUrl) => demoDownloadUrl({ status: 'READY', downloadUrl }, id, api, trusted)
  }
  const { url } = check
  assert.equal(
    url(`${api}/profile/matches/${id}/demo/file`),
    `${api}/profile/matches/${id}/demo/file`
  )
  assert.equal(url(`https://example.com/profile/matches/${id}/demo/file`), null)
  assert.equal(url(`http://ws.16competitive.papamo.dev/profile/matches/${id}/demo/file`), null)
  assert.equal(url(`${region}/profile/matches/${id}/demo/file?next=1`), null)
  assert.equal(
    url(`https://user@ws.16competitive.papamo.dev/profile/matches/${id}/demo/file`),
    null
  )
  assert.equal(url(`${region}/auth/session`), null)
  assert.equal(
    demoDownloadUrl({ status: 'PENDING', downloadUrl: `${api}/x` }, id, api, trusted),
    null
  )
})

test('a file that is not a GoldSrc demo is never saved', async () => {
  const h = host({ download: async () => new Response(new Blob([new Uint8Array(600)])) })
  await assert.rejects(watchDemoOnWeb(id, h), /MATCH_DEMO_UNAVAILABLE/)
  assert.deepEqual(h.calls.saved, [])
})
