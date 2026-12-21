import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'

// Values built inside the vm context have that context's prototypes.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
const plain = (value) => JSON.parse(JSON.stringify(value))
const player = 'b1d7351b-1de9-4289-b558-7fdd586eeea6'
const recording = 'abed714b-7416-4318-b4de-ebb21182cd68'
const match = '5b17f0bb-9fd2-4a29-a151-9ac4a28973d6'

// JavaScript test fixture; TypeScript return annotations are not valid in .mjs.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
async function load(respond) {
  const requests = []
  const context = vm.createContext({
    URL,
    URLSearchParams,
    AbortSignal,
    JSON,
    Date,
    Map,
    Number,
    String,
    Math,
    console,
    fetch: async (url, init) => {
      requests.push({
        url: String(url),
        method: init.method,
        body: init.body,
        headers: init.headers
      })
      const [status, body] = respond(String(url), init)
      return new Response(JSON.stringify(body), { status })
    }
  })
  const mocks = {
    './auth': { getSessionToken: () => 'test-token' },
    './config': { API_BASE_URL: 'https://api.example' },
    '../shared/admin-demos': { ADMIN_REVIEW_STATUSES: ['CLEARED', 'WATCH', 'CHEATING'] }
  }
  const source = ts.transpileModule(await readFile('src/main/admin-review.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const module = new vm.SourceTextModule(source, { context })
  await module.link(async (specifier) => {
    const exports = mocks[specifier]
    if (!exports) throw new Error(`unexpected import ${specifier}`)
    return new vm.SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
      },
      { context }
    )
  })
  await module.evaluate()
  return { api: module.namespace, requests }
}

const summary = {
  score: 60,
  level: 'HIGH',
  suspiciousMatchCount: 1,
  observationCount: 6,
  reportCount: 0,
  distinctReporterCount: 0,
  latestActivityAt: '2026-12-20T10:00:00.000Z',
  contributions: [{ code: 'OPENGL_WRAPPER', severity: 'high', matchCount: 1, points: 40 }],
  reviewPool: { restricted: true, score: 60, threshold: 50, reason: 'x' },
  review: {
    status: 'WATCH',
    note: 'n',
    reviewedByPlayerId: player,
    reviewedAt: '2026-12-20T11:00:00.000Z'
  }
}

test('the queue uses the anti-cheat review list with the portal defaults and keeps its order', async () => {
  const { api, requests } = await load(() => [
    200,
    {
      players: [
        { id: player, username: 'xtample', email: 'secret@example.com', antiCheat: summary },
        {
          id: recording,
          username: 'other',
          antiCheat: { ...summary, score: 20, level: 'LOW', review: null }
        }
      ],
      pagination: { page: 1, pageSize: 25, total: 2, totalPages: 1 }
    }
  ])
  const list = plain(
    await api.listAdminReview({ page: 1, scoredOnly: true, showCleared: false, search: ' xt ' })
  )
  const url = new URL(requests[0].url)
  assert.equal(url.pathname, '/admin/anti-cheat/players')
  assert.equal(url.searchParams.get('scoredOnly'), 'true')
  assert.equal(url.searchParams.get('showCleared'), 'false')
  assert.equal(url.searchParams.get('search'), 'xt')
  assert.equal(requests[0].headers.authorization, 'Bearer test-token')
  assert.deepEqual(
    list.players.map((row) => [row.username, row.antiCheat.score]),
    [
      ['xtample', 60],
      ['other', 20]
    ]
  )
  // Only what the screen needs crosses into the renderer.
  assert.equal('email' in list.players[0], false)
  assert.deepEqual(list.players[0].antiCheat.reviewPool, {
    restricted: true,
    score: 60,
    threshold: 50
  })
  assert.equal(list.players[0].antiCheat.review.status, 'WATCH')
})

test('a non-administrator gets no queue, and bad input never reaches the API', async () => {
  const { api, requests } = await load(() => [403, { error: 'FORBIDDEN' }])
  assert.equal(await api.listAdminReview({ page: 1 }), null)
  await assert.rejects(api.listAdminReview({ page: 0 }), /Invalid page/)
  await assert.rejects(api.getAdminReview('../players'), /Invalid player/)
  await assert.rejects(api.decideAdminReview(player, 'BANNED', ''), /Invalid decision/)
  await assert.rejects(api.decideAdminReview(player, 'WATCH', 'x'.repeat(501)), /Invalid note/)
  assert.equal(requests.length, 1)
})

test('player detail groups signals, keeps demos and reports, and works out whether a ban is active', async () => {
  const observations = [
    {
      observedAt: '2026-12-19T10:00:00.000Z',
      signals: [
        { code: 'OPENGL_WRAPPER', severity: 'warning', detail: 'opengl32.dll redirected' },
        { code: 'HL_INJECTED_DLL', severity: 'info' }
      ]
    },
    {
      observedAt: '2026-12-20T10:00:00.000Z',
      signals: [{ code: 'OPENGL_WRAPPER', severity: 'high' }]
    },
    { observedAt: '2026-12-18T10:00:00.000Z', signals: [{ code: 'SPEED', severity: 'info' }] }
  ]
  const { api } = await load(() => [
    200,
    {
      player: { id: player, username: 'xtample', email: 'secret@example.com' },
      antiCheat: summary,
      observations,
      reports: [
        {
          id: recording,
          matchId: match,
          reporterUsername: 'r',
          reason: 'WALL_HACK',
          description: 'd',
          round: 3,
          createdAt: '2026-12-20T10:00:00.000Z'
        }
      ],
      reviewHistory: [
        {
          id: 'h1',
          status: 'WATCH',
          note: null,
          reviewerUsername: 'admin',
          reviewedAt: '2026-12-20T11:00:00.000Z'
        },
        {
          id: 'h2',
          status: 'UNKNOWN',
          reviewerUsername: 'admin',
          reviewedAt: '2026-12-20T11:00:00.000Z'
        }
      ],
      enforcement: {
        ban: {
          reason: 'r',
          signatureCode: 'SIG',
          offenseCount: 1,
          permanent: false,
          bannedAt: '2026-12-01T00:00:00.000Z',
          expiresAt: '2099-01-01T00:00:00.000Z',
          revokedAt: null
        },
        recordings: [
          {
            id: recording,
            matchId: match,
            triggerScore: 60,
            ownerNodeId: 'europe-east-api-1',
            status: 'READY',
            fileName: 'x.dem.zst',
            localPath: '/root/secret',
            sizeBytes: 200000,
            error: null,
            requestedAt: '2026-12-20T10:00:00.000Z'
          }
        ],
        hardware: { latest: { hardwareFingerprintHash: 'hash' }, fingerprints: [] }
      }
    }
  ])
  const detail = plain(await api.getAdminReview(player))
  assert.deepEqual(
    detail.signals.map((signal) => [
      signal.code,
      signal.severity,
      signal.occurrences,
      signal.latestAt
    ]),
    [
      ['OPENGL_WRAPPER', 'high', 2, '2026-12-20T10:00:00.000Z'],
      ['SPEED', 'info', 1, '2026-12-18T10:00:00.000Z']
    ]
  )
  assert.equal(detail.recordings[0].status, 'READY')
  assert.equal('localPath' in detail.recordings[0], false)
  assert.equal('hardware' in detail, false)
  assert.equal(detail.reports[0].round, 3)
  assert.deepEqual(
    detail.history.map((row) => row.id),
    ['h1']
  )
  assert.equal(detail.ban.active, true)
})

test('decisions and ban reversals send the portal requests', async () => {
  const { api, requests } = await load(() => [200, { ok: true }])
  await api.decideAdminReview(player, 'CHEATING', '  aimbot in round 4  ')
  await api.decideAdminReview(player, 'CLEARED', '')
  await api.reverseAdminBan(player, '')
  assert.deepEqual(
    requests.map((request) => [request.method, new URL(request.url).pathname, request.body]),
    [
      [
        'PUT',
        `/admin/anti-cheat/players/${player}/review`,
        JSON.stringify({ status: 'CHEATING', note: 'aimbot in round 4' })
      ],
      ['PUT', `/admin/anti-cheat/players/${player}/review`, JSON.stringify({ status: 'CLEARED' })],
      ['POST', `/admin/anti-cheat/players/${player}/reverse-ban`, JSON.stringify({})]
    ]
  )
})

test('a failed decision reports the status instead of succeeding quietly', async () => {
  const { api } = await load(() => [500, { error: 'boom' }])
  await assert.rejects(
    api.decideAdminReview(player, 'WATCH', ''),
    /Could not save the decision \(500\)/
  )
})
