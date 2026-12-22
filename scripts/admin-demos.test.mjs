import { test } from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { EventEmitter } from 'node:events'
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ts from 'typescript'
const id = 'abed714b-7416-4318-b4de-ebb21182cd68'
// JavaScript test fixture; TypeScript return annotations are not valid in .mjs.
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
async function fixture(options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'demo-test-'))
  await mkdir(join(directory, 'cstrike'))
  await writeFile(join(directory, 'hl.exe'), '')
  const launched = []
  const requests = []
  const bytes = Buffer.alloc(544 + (options.tail?.length ?? 0))
  if (options.tail) bytes.set(options.tail, 544)
  bytes.write('HLDEMO')
  bytes.writeInt32LE(5, 8)
  bytes.writeInt32LE(options.protocol ?? 48, 12)
  const legacy = join(directory, 'won')
  const mod = options.mod ?? 'cstrk13'
  await mkdir(join(legacy, mod), { recursive: true })
  const displayFix = []
  const context = vm.createContext({
    process: {
      platform: options.platform ?? 'win32',
      env: { PATH: 'path', SIXTEEN_SESSION: 'removed' }
    },
    Buffer,
    URL,
    AbortSignal,
    Set,
    Promise,
    console,
    fetch: async (url) => {
      requests.push(String(url))
      if (String(url).endsWith('demo-playback-permission'))
        return new Response('{}', { status: options.busy ? 409 : 200 })
      if (String(url).includes('/fastdl/'))
        return String(url).includes('lost')
          ? new Response('{}', { status: 404 })
          : new Response(Buffer.concat([Buffer.from('IDSP'), Buffer.alloc(60)]))
      if (String(url).endsWith('/demo'))
        return new Response(
          JSON.stringify({
            status: 'READY',
            downloadUrl: options.evil
              ? `https://evil.example/profile/matches/${id}/demo/file`
              : `https://region.example/profile/matches/${id}/demo/file`
          }),
          { status: options.busy ? 409 : options.forbidden ? 404 : 200 }
        )
      if (String(url).endsWith('/download'))
        return new Response(
          JSON.stringify({
            status: 'READY',
            downloadUrl: options.evil
              ? `https://evil.example/admin/anti-cheat/recordings/${id}/file`
              : `https://api.example/admin/anti-cheat/recordings/${id}/file`
          }),
          { status: options.forbidden ? 403 : 200 }
        )
      if (options.split)
        return new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(bytes.subarray(0, 10))
              controller.enqueue(bytes.subarray(10))
              controller.close()
            }
          })
        )
      return new Response(options.invalid ? 'not a demo' : bytes)
    }
  })
  const mocks = {
    './game/mac-xash': { macLaunchArgs: () => [], macGameDataRoot: () => '' },
    electron: { app: { getPath: () => directory } },
    './legacy-game-service': {
      LegacyGameService: class {
        // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
        async get() {
          return {
            ok: true,
            value: {
              installation: options.missing
                ? null
                : {
                    executablePath: join(legacy, 'hl.exe'),
                    folderPath: legacy,
                    gameDirectory: join(legacy, mod),
                    modDirectory: mod
                  }
            }
          }
        }
      }
    },
    './adapters/cs13': {
      cs13Adapter: {
        buildMenuLaunchPlan: (installation) => ({
          executable: options.platform === 'linux' ? 'wine' : installation.executablePath,
          args: [
            ...(options.platform === 'linux' ? [installation.executablePath] : []),
            '-game',
            installation.modDirectory
          ],
          cwd: installation.folderPath
        })
      }
    },
    './cs13-display-fix-runtime': { startCs13DisplayFix: async (path) => displayFix.push(path) },
    './auth': { getSessionToken: () => 'test-token' },
    './config': { API_BASE_URL: 'https://api.example' },
    './game/game-settings': {
      getGameSettings: async () => ({}),
      getSavedCs16Executable: async () => join(directory, 'hl.exe')
    },
    './game/cs16-installation': {
      resolveCs16LaunchTarget: async (gameExecutable) => ({
        gameExecutable,
        executable: 'steam',
        argumentPrefix: ['-applaunch', '10', '-game', 'cstrike']
      })
    },
    './matchmaking-regions': {
      getMatchmakingNodes: async () => [{ publicApiUrl: 'https://region.example' }],
      resolvePreferredMatchmakingApiUrl: async () => 'https://region.example'
    },
    './matchmaking': { matchmakingConnection: { isBusyForDemo: () => false } },
    'node:child_process': {
      spawn: (...args) => {
        launched.push(args)
        const child = new EventEmitter()
        child.unref = () => {}
        queueMicrotask(() => child.emit('spawn'))
        return child
      }
    }
  }
  const source = ts.transpileModule(await readFile('src/main/admin-demos.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
  }).outputText
  const module = new vm.SourceTextModule(source, { context })
  await module.link(async (specifier) => {
    // Playback itself lives in its own module, shared with the web helper's runtime.
    if (specifier === './demo-playback') {
      const playbackSource = ts.transpileModule(
        await readFile('src/main/demo-playback.ts', 'utf8'),
        {
          compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
        }
      ).outputText
      return new vm.SourceTextModule(playbackSource, { context })
    }
    if (specifier === './game/cs13-demo') {
      const legacySource = ts.transpileModule(
        await readFile('src/main/game/cs13-demo.ts', 'utf8'),
        {
          compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
        }
      ).outputText
      return new vm.SourceTextModule(legacySource, { context })
    }
    const exports =
      mocks[specifier] ??
      (await import(
        specifier === '../shared/demo-custom-files'
          ? '../src/shared/demo-custom-files.ts'
          : specifier
      ))
    return new vm.SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
      },
      { context }
    )
  })
  await module.evaluate()
  return {
    api: module.namespace,
    legacy,
    displayFix,
    launched,
    requests,
    directory,
    cleanup: () => rm(directory, { recursive: true, force: true })
  }
}
test('authorized demo download is validated, placed in cstrike, and passed as a safe argument', async () => {
  const f = await fixture()
  try {
    await f.api.watchAdminDemo(id)
    assert.equal(f.launched.length, 1)
    const args = f.launched[0][1]
    assert.equal(args.at(-2), '+viewdemo')
    assert.doesNotMatch(args.at(-1), /[+-]/, 'GoldSrc treats +/- as startup command separators')
    assert.match(args.at(-1), /^16c_review_[a-f0-9-]+_[a-f0-9]{8}$/)
    assert.deepEqual(await readdir(join(f.directory, 'cstrike')), [args.at(-1) + '.dem'])
  } finally {
    await f.cleanup()
  }
})
test('head-tag sprites a recording names are fetched before the game starts, and existing ones kept', async () => {
  const names = join('sprites', '16competitive', 'tag', 'v1', 'names')
  const tail = Buffer.from(
    ['harlo', 'mine', 'lost']
      .map((name) => `sprites/16competitive/tag/v1/names/${name}.spr\0`)
      .join('')
  )
  const f = await fixture({ tail })
  try {
    await mkdir(join(f.directory, 'cstrike', names), { recursive: true })
    await writeFile(join(f.directory, 'cstrike', names, 'mine.spr'), 'kept')
    await f.api.watchAdminDemo(id)
    assert.equal(f.launched.length, 1)
    assert.deepEqual((await readdir(join(f.directory, 'cstrike', names))).sort(), [
      'harlo.spr',
      'mine.spr'
    ])
    assert.equal(await readFile(join(f.directory, 'cstrike', names, 'mine.spr'), 'utf8'), 'kept')
    assert.deepEqual(
      f.requests.filter((url) => url.includes('/fastdl/')).sort(),
      ['harlo', 'lost'].map(
        (name) => `https://api.example/fastdl/sprites/16competitive/tag/v1/names/${name}.spr`
      )
    )
  } finally {
    await f.cleanup()
  }
})
test('denies busy accounts, forbidden recordings, foreign download origins, and invalid demo files', async () => {
  for (const options of [{ busy: true }, { forbidden: true }, { evil: true }, { invalid: true }]) {
    const f = await fixture(options)
    try {
      await assert.rejects(f.api.watchAdminDemo(id))
      assert.equal(f.launched.length, 0)
      assert.deepEqual(await readdir(join(f.directory, 'cstrike')), [])
      assert.equal(
        f.requests.some((url) => url.startsWith('https://evil.example')),
        false
      )
    } finally {
      await f.cleanup()
    }
  }
})

test('match-history replay uses regional authorization and opens the game directly', async () => {
  const f = await fixture()
  try {
    await f.api.watchMatchDemo(id)
    assert.equal(f.launched.length, 1)
    assert.equal(f.launched[0][1].at(-2), '+viewdemo')
    assert.ok(f.requests.every((url) => url.startsWith('https://region.example/profile/matches/')))
    assert.equal(f.requests.filter((url) => url.endsWith('/demo')).length, 3)
  } finally {
    await f.cleanup()
  }
})
test('match replay refuses expired/unauthorized, busy, unsafe and corrupt recordings', async () => {
  for (const options of [{ forbidden: true }, { busy: true }, { evil: true }, { invalid: true }]) {
    const f = await fixture(options)
    try {
      await assert.rejects(f.api.watchMatchDemo(id))
      assert.equal(f.launched.length, 0)
      assert.deepEqual(await readdir(join(f.directory, 'cstrike')), [])
    } finally {
      await f.cleanup()
    }
  }
})

test('protocol 45 replays use the saved CS 1.3 mod and never use Steam or CS 1.6', async () => {
  for (const [platform, mod] of [
    ['win32', 'cstrike'],
    ['linux', 'cstrk13']
  ]) {
    const f = await fixture({ protocol: 45, split: true, platform, mod })
    try {
      await f.api.watchMatchDemo(id)
      const [executable, args, options] = f.launched[0]
      const hl = join(f.legacy, 'hl.exe')
      assert.equal(executable, platform === 'win32' ? hl : 'wine')
      assert.deepEqual([...args.slice(-4, -1)], ['-game', mod, '+playdemo'])
      assert.equal(options.cwd, f.legacy)
      assert.equal(options.env.SIXTEEN_SESSION, undefined)
      assert.deepEqual(f.displayFix, platform === 'win32' ? [hl] : [])
      assert.deepEqual(await readdir(join(f.directory, 'cstrike')), [])
      const demo = await readFile(join(f.legacy, mod, args.at(-1) + '.dem'))
      assert.equal(demo.length, 544)
      assert.equal(demo.readInt32LE(12), 45)
    } finally {
      await f.cleanup()
    }
  }
})

test('missing CS 1.3 or an unknown protocol never falls back to 1.6', async () => {
  for (const protocol of [45, 99]) {
    const f = await fixture({ protocol, missing: true })
    try {
      await assert.rejects(
        f.api.watchMatchDemo(id),
        protocol === 45 ? /CS13_INSTALLATION/ : /protocol/
      )
      assert.equal(f.launched.length, 0)
      assert.deepEqual(await readdir(join(f.directory, 'cstrike')), [])
    } finally {
      await f.cleanup()
    }
  }
})
