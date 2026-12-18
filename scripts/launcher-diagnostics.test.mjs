import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setDefaultMimeHandler } from '../src/main/linux-mimeapps.ts'
import { postDiagnosticReport } from '../src/main/diagnostic-report-request.ts'
import {
  collectGameConsoleLogs,
  collectHelperConsoleLogs,
  boundDiagnosticReply,
  setGameConsoleDirectory,
  redactReportLogs
} from '../src/main/game/game-console-logs.ts'
import {
  readMatchLaunchDiagnostics,
  saveMatchLaunchDiagnostics
} from '../src/main/game/match-launch-diagnostics.ts'

test('a failed public-game join can report diagnostics without claiming match membership', async () => {
  const calls = []
  const body = {
    description: 'Arena did not launch',
    matchId: 'attempted-match',
    deduplicationKey: 'attempt-report',
    logs: 'launch failed',
    clientVersion: 'test'
  }
  const response = await postDiagnosticReport(
    'https://regional.example',
    'session',
    body,
    async (url, options) => {
      calls.push({ url, ...options, payload: JSON.parse(options.body) })
      return calls.length === 1
        ? Response.json({ error: 'MATCH_ACCESS_DENIED' }, { status: 403 })
        : Response.json({ id: 'saved' }, { status: 201 })
    }
  )
  assert.equal(response.status, 201)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].payload.matchId, body.matchId)
  assert.equal(calls[1].payload.matchId, undefined)
  assert.equal(calls[1].payload.deduplicationKey, body.deduplicationKey)
  assert.match(calls[1].payload.logs, /match membership not verified/)
  assert.match(calls[1].payload.logs, /launch failed/)
  assert.equal(calls[1].url, calls[0].url)
  assert.deepEqual(calls[1].headers, calls[0].headers)
  assert.equal(body.matchId, 'attempted-match')
})

test('a signed-out report is sent without an authorization header', async () => {
  const calls = []
  const response = await postDiagnosticReport(
    'https://regional.example',
    null,
    { description: 'Steam sign-in fails', logs: 'logs', clientVersion: 'test', contact: 'p#1' },
    async (url, options) => {
      calls.push({ url, ...options })
      return Response.json({ id: 'saved' }, { status: 201 })
    }
  )
  assert.equal(response.status, 201)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].headers.authorization, undefined)
  assert.equal(JSON.parse(calls[0].body).contact, 'p#1')
})

test('report fallback does not retry authentication, network or unrelated access failures', async () => {
  for (const [status, error, matchId] of [
    [401, 'INVALID_CREDENTIALS', 'match'],
    [403, 'FORBIDDEN', 'match'],
    [500, 'SERVER_ERROR', 'match'],
    [403, 'MATCH_ACCESS_DENIED', undefined],
    [201, undefined, 'match']
  ]) {
    let calls = 0
    const response = await postDiagnosticReport(
      'https://regional.example',
      'session',
      { description: 'test', logs: 'test', clientVersion: 'test', matchId },
      async () => {
        calls++
        return Response.json({ error }, { status })
      }
    )
    assert.equal(response.status, status)
    assert.equal(calls, 1)
  }
  await assert.rejects(
    postDiagnosticReport(
      'https://regional.example',
      'session',
      { description: 'test', logs: 'test', clientVersion: 'test', matchId: 'match' },
      async () => {
        throw new Error('offline')
      }
    ),
    /offline/
  )
})

test('report fallback stays bounded and returns a failed retry without looping', async () => {
  let calls = 0
  const response = await postDiagnosticReport(
    'https://regional.example',
    'session',
    { description: 'test', logs: 'x'.repeat(500_000), clientVersion: 'test', matchId: 'match' },
    async (_url, options) => {
      calls++
      assert.ok(JSON.parse(options.body).logs.length <= 500_000)
      return Response.json({ error: 'MATCH_ACCESS_DENIED' }, { status: 403 })
    }
  )
  assert.equal(calls, 2)
  assert.equal(response.status, 403)
})

test('connection rejection categories survive redaction without leaking accompanying secrets', () => {
  assert.equal(
    redactReportLogs(`cmd 16c13_auth ${'b'.repeat(32)}`),
    '[redacted line containing credentials]'
  )
  assert.equal(
    redactReportLogs(`16competitive_auth _16c_0123456789abcdef 7 ${'a'.repeat(32)}`),
    '[redacted line containing credentials]'
  )
  const logs = redactReportLogs(
    'No password set. Clean your userinfo. password secret-one\r\n' +
      'No password set. Clean your user info\n' +
      'Invalid server password secret-two\n' +
      'password secret-three\n' +
      'Info string length exceeded\n' +
      '[1.6 Competitive] Join stage: identity-final\n'
  )
  assert.equal(logs.split('\n')[0], '[Connection diagnostic] missing-server-password')
  assert.equal(logs.split('\n')[1], '[Connection diagnostic] missing-server-password')
  assert.match(logs, /rejected-server-password/)
  assert.ok(!logs.includes('secret-'))
  assert.match(logs, /Info string length exceeded/)
  assert.match(logs, /Join stage: identity-final/)
  assert.equal(redactReportLogs(logs), logs)
})

test('Legacy reports read the launched mod instead of old 1.6 console output', async () => {
  const directory = await mkdtemp(join(tmpdir(), '16c-legacy-report-'))
  try {
    await mkdir(join(directory, 'cstrk13'))
    await mkdir(join(directory, 'cstrike'))
    await writeFile(
      join(directory, 'cstrk13', 'qconsole.log'),
      'Legacy signon\ncmd 16c13_auth private\n'
    )
    await writeFile(join(directory, 'cstrike', 'qconsole.log'), 'unrelated old game\n')
    setGameConsoleDirectory(directory, 'cstrk13')
    const logs = await collectGameConsoleLogs()
    assert.match(logs, /Legacy signon/)
    assert.ok(!logs.includes('private'))
    assert.ok(!logs.includes('unrelated old game'))
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('MIME registration preserves unrelated defaults and replaces only demo handlers', () => {
  const previous =
    '[Default Applications]\ntext/plain=editor.desktop;\nx-scheme-handler/competitive16=old.desktop;\n[Added Associations]\nimage/png=view.desktop;\n'
  const updated = setDefaultMimeHandler(previous, 'x-scheme-handler/competitive16', 'new.desktop')
  assert.ok(updated.includes('text/plain=editor.desktop;'))
  assert.ok(updated.includes('[Added Associations]\nimage/png=view.desktop;'))
  assert.ok(!updated.includes('old.desktop'))
  assert.equal(
    setDefaultMimeHandler(updated, 'x-scheme-handler/competitive16', 'new.desktop'),
    updated
  )
  assert.ok(
    setDefaultMimeHandler(
      '[Added Associations]\ntext/plain=editor.desktop;\n',
      'x-scheme-handler/competitive16',
      'new.desktop'
    ).includes('[Default Applications]\nx-scheme-handler/competitive16=new.desktop;')
  )
})

test('reports include bounded console tails after exit with credentials removed', async () => {
  const directory = await mkdtemp(join(tmpdir(), '16c-console-report-'))
  try {
    await mkdir(join(directory, 'cstrike'))
    await writeFile(
      join(directory, 'qconsole.log'),
      'old line\n'.repeat(20000) +
        'password "secret-password"\nsetinfo "_16c" "secret-token"\nsetinfo "_16c_0123456789abcdef" "new-secret-token"\nBad command character in client command\n'
    )
    await writeFile(
      join(directory, 'cstrike', 'qconsole.log'),
      'Banned for move commands flooding (Avg)\n'
    )
    setGameConsoleDirectory(directory)
    const logs = await collectGameConsoleLogs()
    assert.ok(logs.includes('Bad command character'))
    assert.ok(logs.includes('Banned for move commands'))
    assert.ok(logs.length < 132000)
    assert.ok(!logs.includes('secret-password'))
    assert.ok(!logs.includes('secret-token'))
    assert.ok(!logs.includes('new-secret-token'))
    assert.ok(
      !redactReportLogs('{"joinToken":"private"}\nAuthorization: Bearer private').includes(
        'private'
      )
    )
    assert.match(redactReportLogs('{"tokenFingerprint":"8f9a12b3c4d5"}'), /8f9a12b3c4d5/)
    await rm(join(directory, 'qconsole.log'))
    await rm(join(directory, 'cstrike', 'qconsole.log'))
    assert.match(await collectGameConsoleLogs(), /Not found/)
    if (process.platform !== 'win32') {
      await writeFile(join(directory, 'private.txt'), 'private file')
      await symlink(join(directory, 'private.txt'), join(directory, 'qconsole.log'))
      assert.ok(!(await collectGameConsoleLogs()).includes('private file'))
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
const launchContext = (matchId) => ({
  matchId,
  preparedAt: '2026-10-06T19:07:33.000Z',
  clientVersion: '2026.1006.5',
  helperVersion: '0.1.40',
  platform: 'win32',
  endpoint: '127.0.0.1:27015',
  tokenFingerprint: 'c14104d3d89b',
  handoff: 'native-nextclient',
  distribution: 'nextclient'
})

test('delayed reports retain the launch version and fingerprint without storing credentials', async () => {
  const directory = await mkdtemp(join(tmpdir(), '16c-launch-context-'))
  try {
    await saveMatchLaunchDiagnostics(directory, {
      ...launchContext('prior-match'),
      joinToken: 'never-persist-this-token',
      password: 'never-persist-this-password'
    })
    const disk = await readFile(join(directory, 'match-prior-match.json'), 'utf8')
    assert.ok(!disk.includes('never-persist'))
    // This reader has no process/session state and can run after a launcher update.
    const report = await readMatchLaunchDiagnostics(directory, 'prior-match')
    assert.match(report, /2026\.1006\.5/)
    assert.match(report, /c14104d3d89b/)
    assert.match(report, /2026-10-06T19:07:33/)
    await saveMatchLaunchDiagnostics(directory, {
      ...launchContext('standard-launch'),
      handoff: 'startup-exec'
    })
    assert.match(await readMatchLaunchDiagnostics(directory, 'standard-launch'), /startup-exec/)
    assert.match(
      await readMatchLaunchDiagnostics(directory, 'missing'),
      /reporting client version may differ/
    )
    for (let i = 0; i < 22; i++) {
      await saveMatchLaunchDiagnostics(directory, launchContext(`new-${i}`))
    }
    assert.equal((await readdir(directory)).length, 20)
    assert.match(await readMatchLaunchDiagnostics(directory, 'new-21'), /c14104d3d89b/)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('launch reports reject traversal, oversized files, wrong matches and symlinks', async () => {
  const directory = await mkdtemp(join(tmpdir(), '16c-launch-context-invalid-'))
  try {
    await assert.rejects(saveMatchLaunchDiagnostics(directory, launchContext('../outside')))
    await assert.rejects(readMatchLaunchDiagnostics(directory, '../outside'))
    await writeFile(
      join(directory, 'match-mismatch.json'),
      JSON.stringify(launchContext('another'))
    )
    assert.match(await readMatchLaunchDiagnostics(directory, 'mismatch'), /invalid/)
    await writeFile(join(directory, 'match-large.json'), 'x'.repeat(5000))
    assert.match(await readMatchLaunchDiagnostics(directory, 'large'), /invalid/)
    await writeFile(join(directory, 'match-bad.json'), '{broken json')
    assert.match(await readMatchLaunchDiagnostics(directory, 'bad'), /invalid/)
    if (process.platform !== 'win32') {
      await writeFile(join(directory, 'private.txt'), 'private text')
      await symlink(join(directory, 'private.txt'), join(directory, 'match-linked.json'))
      const report = await readMatchLaunchDiagnostics(directory, 'linked')
      assert.match(report, /invalid/)
      assert.ok(!report.includes('private text'))
    }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('Firefox-style exception stacks keep the message in submitted renderer logs', async () => {
  const ts = await import('typescript')
  const source = (
    await readFile(new URL('../src/renderer/src/diagnostic-logs.ts', import.meta.url), 'utf8')
  ).replace(/^import .*$/gm, '')
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS }
  }).outputText
  const exports = {}
  const capturedConsole = Object.fromEntries(
    ['log', 'info', 'warn', 'error', 'debug'].map((level) => [level, () => {}])
  )
  new Function(
    'exports',
    'console',
    'serverClockNow',
    'MatchmakingDiagnostics',
    'window',
    'document',
    js
  )(
    exports,
    capturedConsole,
    () => 0,
    class {
      /* eslint-disable-next-line @typescript-eslint/explicit-function-return-type */
      report() {
        return '{}'
      }
    },
    { location: { protocol: 'https:', pathname: '/pwa/' } },
    { visibilityState: 'visible' }
  )
  exports.installDiagnosticLogCapture()
  const error = new Error('Native asset sync failed')
  error.stack = 'syncNativeAssets@https://example.test/app.js:1:2'
  capturedConsole.warn('[GameSettings] early helper asset sync failed', error)
  assert.match(exports.getRendererDiagnosticLogs().join('\n'), /Error: Native asset sync failed/)
})

test('helper report reads only new console lines for the authenticated match and fits the bridge', async () => {
  const root = await mkdtemp(join(tmpdir(), 'report-console-'))
  try {
    const { createHash } = await import('node:crypto')
    const ownerHash = createHash('sha256').update('player').digest('hex')
    const mod = join(root, 'cstrk13')
    await mkdir(mod)
    const before = 'prior match\n'
    const at = Date.now() - 1000
    await writeFile(
      join(root, 'last-match-console.json'),
      JSON.stringify({
        root,
        gameMod: 'cstrk13',
        at,
        ownerHash,
        matchId: 'match',
        lengths: [0, before.length]
      })
    )
    await writeFile(
      join(mod, 'qconsole.log'),
      before + 'Connecting...\npassword abc\nRetrying...\n'
    )
    const logs = await collectHelperConsoleLogs(root, 'player', 'match')
    assert.match(logs, /Connecting/)
    assert.doesNotMatch(logs, /prior match|abc/)
    for (const args of [
      ['other', 'match'],
      ['player', 'other']
    ])
      assert.doesNotMatch(await collectHelperConsoleLogs(root, ...args), /Connecting/)
    const bounded = boundDiagnosticReply(logs + '🔥"'.repeat(200000))
    assert.ok(bounded.startsWith(logs))
    assert.ok(Buffer.byteLength(JSON.stringify({ ok: true, logs: bounded })) < 220000)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
