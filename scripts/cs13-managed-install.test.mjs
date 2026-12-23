import assert from 'node:assert/strict'
import { createReadStream } from 'node:fs'
import { mkdtemp, mkdir, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { Readable } from 'node:stream'
import { mock, test } from 'node:test'
import { build } from 'esbuild'
import { create } from 'zustand'
import ts from 'typescript'
import yauzl from 'yauzl'
import { buffer } from 'node:stream/consumers'

const compiled = await build({
  stdin: {
    contents:
      "export * from './src/main/game/cs13-managed-install'; export * from './src/main/game/legacy-game-service'; export * from './src/main/game/cs13-hud-wad'; export {LegacyInstallationError} from './src/main/game/adapters/cs13'",
    resolveDir: process.cwd()
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false
})
const mod = { exports: {} }
new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(
  createRequire(import.meta.url),
  mod,
  mod.exports
)
const { supportedWonBase, installCs13, copyMissingTree } = mod.exports
const distribution = JSON.parse(
  await readFile(new URL('../resources/cs13-setup/distribution.json', import.meta.url), 'utf8')
)
const archiveId = distribution.sha256

test('desktop install IPC checks the offer before touching files or opening a picker; choosing an existing folder stays local', async () => {
  const source = ts.transpileModule(
    await readFile(new URL('../src/main/game/legacy-game-ipc.ts', import.meta.url), 'utf8'),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }
  ).outputText
  let policies = 0,
    pickers = 0
  const handlers = new Map()
  const channels = {
    install: 'install',
    choose: 'choose',
    get: 'get',
    launch: 'launch',
    openDownload: 'openDownload'
  }
  const deps = {
    electron: {
      app: { getPath: () => '/unneeded' },
      ipcMain: { handle: (key, fn) => handlers.set(key, fn) },
      dialog: {
        showOpenDialog: async () => {
          pickers++
          return { canceled: true }
        }
      }
    },
    './legacy-game-service': {
      LegacyGameService: class extends mod.exports.LegacyGameService {
        get = assert.fail.bind(assert, 'Declined install read the game profile')
      }
    },
    './adapters/cs13': mod.exports,
    '../partner-branding': {
      isCs13InstallOffered: async () => {
        policies++
        return false
      }
    },
    '../matchmaking': { matchmakingConnection: { isBusyForDemo: () => false } },
    '../../shared/legacy-game': { LEGACY_GAME_CHANNELS: channels },
    './cs13-managed-install': { installCs13: assert.fail },
    'node:path': { join }
  }
  const ipc = {}
  new Function('require', 'exports', source)((id) => deps[id] ?? {}, ipc)
  ipc.registerLegacyGameIpc()
  assert.deepEqual(await handlers.get('install')(), { ok: false, error: 'installUnavailable' })
  assert.equal(pickers, 0)
  assert.deepEqual(await handlers.get('choose')(), { ok: true, value: null })
  assert.equal(pickers, 1)
  assert.equal(policies, 1)
  deps['../partner-branding'].isCs13InstallOffered = async () => true
  deps['./legacy-game-service'].LegacyGameService = class {
    choose = mock.fn((fn) => fn())
    get = mock.fn(async () => ({ ok: true, value: { folderPath: null } }))
  }
  const progress = { phase: 'downloading', downloadedBytes: 50, totalBytes: 100 }
  let delivered
  const event = { sender: { isDestroyed: () => false, send: (_, value) => { delivered = value } } }
  Object.assign(deps['./cs13-managed-install'], {
    findWonSource: async () => '/detected-base',
    installCs13: async (storage, previous, source, platform, region, report) => {
      assert.equal(storage, join('/unneeded', 'games', 'cs13'))
      report(progress)
      return source()
    }
  })
  ipc.registerLegacyGameIpc()
  assert.equal(await handlers.get('install')(event), '/detected-base')
  assert.equal(pickers, 1)
  assert.deepEqual(delivered, progress)
  assert.equal(await handlers.get('install')(event, true), null)
  assert.equal(pickers, 2)
  assert.equal(await handlers.get('install')(event, false, true), null)
  assert.equal(pickers, 3)
})

test('repairs the previous package only when folder and receipt identify the same known distribution', async () => {
  const dataRoot = await mkdtemp(join(tmpdir(), 'cs13-old-package-'))
  try {
    const oldId = '3101fe58cfec70d2902cd2249748e97a26ebe95590090a574eda644bbae8d0f0'
    for (const id of [oldId, 'a'.repeat(64)]) {
      const root = join(dataRoot, 'games', 'cs13', id)
      const hud = join(root, 'cstrk13', 'cached.wad')
      const receipt = join(root, '.16competitive-won-install')
      await mkdir(join(root, 'cstrk13'), { recursive: true })
      await writeFile(receipt, archiveId)
      await mod.exports.repairManagedCs13Hud(root, dataRoot)
      await assert.rejects(stat(hud), { code: 'ENOENT' })
      await writeFile(receipt, id)
      await mod.exports.repairManagedCs13Hud(root, dataRoot)
      if (id === oldId)
        assert.deepEqual(await readFile(hud), await readFile('resources/cs13-setup/cached.wad'))
      else await assert.rejects(stat(hud), { code: 'ENOENT' })
    }
  } finally {
    await rm(dataRoot, { recursive: true, force: true })
  }
})

test('settings install keeps one action pending and resolves its toast and selected profile', async () => {
  const source = ts.transpileModule(
    await readFile(
      new URL('../src/renderer/src/features/settings/legacy-game.store.ts', import.meta.url),
      'utf8'
    ),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
  ).outputText
  const feedback = []
  const exports = {}
  const action = Promise.withResolvers()
  let calls = 0
  const modules = {
    zustand: { create },
    'react-toastify': {
      toast: {
        loading: () => {
          feedback.push('pending')
          return 1
        },
        update: (id, options) => {
          assert.equal(id, 1)
          feedback.push(options.type)
        }
      }
    },
    '../i18n/i18n': {
      translate: (_, key) => key,
      useLanguageStore: { getState: () => ({ language: 'en' }) }
    }
  }
  new Function('require', 'exports', 'window', source)((name) => modules[name], exports, {
    api: {
      legacyGame: {
        install: () => {
          calls++
          return action.promise
        }
      }
    }
  })
  const store = exports.useLegacyGameStore
  store.setState({ status: 'idle' })
  const request = store.getState().choose('install')
  await store.getState().choose('install')
  assert.equal(calls, 1)
  assert.equal(store.getState().status, 'installing')
  assert.deepEqual(feedback, ['pending'])
  const profile = { folderPath: '/games/cs13', installation: { game: 'cs13' } }
  action.resolve({ ok: true, value: profile })
  await request
  assert.deepEqual(feedback, ['pending', 'success'])
  assert.equal(store.getState().status, 'idle')
  assert.equal(store.getState().profile, profile)
})

test('a modern hl.exe or an incomplete legacy installation cannot supply a WON base', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cs13-base-test-'))
  try {
    assert.equal(await supportedWonBase(root), false)
    await mkdir(join(root, 'valve'))
    for (const file of ['hl.exe', 'hw.dll', 'valve/pak0.pak'])
      await writeFile(join(root, file), 'fixture')
    assert.equal(await supportedWonBase(root), false)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('an unrecognized existing target is preserved', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cs13-existing-test-'))
  try {
    const target = join(root, archiveId)
    await mkdir(target)
    await writeFile(join(target, 'unrelated'), 'keep')
    await assert.rejects(installCs13(root, null, assert.fail, 'win32'))
    assert.equal(await readFile(join(target, 'unrelated'), 'utf8'), 'keep')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('restoring an installed game adds missing files and never replaces existing ones', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cs13-restore-test-'))
  try {
    const source = join(root, 'package')
    const target = join(root, 'installed')
    await mkdir(join(source, 'cstrk13', 'cl_dlls'), { recursive: true })
    await mkdir(join(target, 'cstrk13'), { recursive: true })
    await writeFile(join(source, 'cstrk13', 'liblist.gam'), 'stock metadata')
    await writeFile(join(source, 'cstrk13', 'cl_dlls', 'client.dll'), 'stock client')
    await writeFile(join(source, 'cstrk13', 'autoexec.cfg'), 'stock')
    await writeFile(join(target, 'cstrk13', 'autoexec.cfg'), 'player')
    await writeFile(join(target, 'cstrk13', 'own.cfg'), 'player')
    assert.equal(await copyMissingTree(source, target), 2)
    assert.equal(await readFile(join(target, 'cstrk13', 'liblist.gam'), 'utf8'), 'stock metadata')
    assert.equal(
      await readFile(join(target, 'cstrk13', 'cl_dlls', 'client.dll'), 'utf8'),
      'stock client'
    )
    assert.equal(await readFile(join(target, 'cstrk13', 'autoexec.cfg'), 'utf8'), 'player')
    assert.equal(await readFile(join(target, 'cstrk13', 'own.cfg'), 'utf8'), 'player')
    assert.equal(await copyMissingTree(source, target), 0)
    // A file where the package has a folder is not a game this installer can repair.
    await mkdir(join(source, 'cstrk13', 'maps'))
    await writeFile(join(source, 'cstrk13', 'maps', 'de_dust.bsp'), 'map')
    await writeFile(join(target, 'cstrk13', 'maps'), 'not a folder')
    await assert.rejects(copyMissingTree(source, target), { code: 'invalidInstallation' })
    assert.equal(await readFile(join(target, 'cstrk13', 'maps'), 'utf8'), 'not a folder')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test("a damaged install with this installer's receipt is repaired instead of refused", async () => {
  const root = await mkdtemp(join(tmpdir(), 'cs13-damaged-test-'))
  const originalFetch = globalThis.fetch
  let requests = 0
  globalThis.fetch = async () => {
    requests++
    throw new Error('offline')
  }
  try {
    const target = join(root, archiveId)
    await mkdir(target)
    await writeFile(join(target, 'kept'), 'keep')
    // No receipt: refused before anything is downloaded.
    await assert.rejects(installCs13(root, null, assert.fail, 'win32'), {
      code: 'invalidInstallation'
    })
    assert.equal(requests, 0)
    // With the receipt the installer goes on to fetch the package for the repair.
    await writeFile(join(target, '.16competitive-won-install'), archiveId)
    await assert.rejects(installCs13(root, null, assert.fail, 'win32'), { code: 'installFailed' })
    assert.ok(requests > 0)
    assert.equal(await readFile(join(target, 'kept'), 'utf8'), 'keep')
  } finally {
    globalThis.fetch = originalFetch
    await rm(root, { recursive: true, force: true })
  }
})

test(
  'a verified archive survives cancellation and installs over an isolated copy of a WON base',
  { skip: !process.env.CS13_TEST_WON_BASE },
  async () => {
    const dataRoot = await mkdtemp(join(tmpdir(), 'cs13-managed-test-'))
    const root = join(dataRoot, 'games', 'cs13')
    const archive = resolve('dist/cs13/CS-1.3.zip')
    const stock = await readFile('resources/cs13-setup/cached.wad')
    const zip = await yauzl.openPromise(archive, { strictFileNames: true, autoClose: false })
    try {
      const found = []
      for await (const entry of zip.eachEntry()) {
        if (!entry.fileName.split('/').some((part) => part.toLowerCase() === 'cached.wad')) continue
        found.push(entry.fileName)
        assert.deepEqual(await buffer(await zip.openReadStreamPromise(entry)), stock)
      }
      assert.deepEqual(found, ['cstrk13/cached.wad'])
    } finally {
      zip.close()
    }
    const originalFetch = globalThis.fetch
    let downloads = 0
    globalThis.fetch = async (_url, options) => {
      const headers = { 'content-length': String(distribution.sizeBytes) }
      if (options?.method === 'HEAD') return new Response(null, { headers })
      downloads++
      return new Response(Readable.toWeb(createReadStream(archive)), { headers })
    }
    try {
      assert.equal(await supportedWonBase(process.env.CS13_TEST_WON_BASE), true)
      assert.equal(
        await installCs13(
          root,
          null,
          async () => null,
          'win32',
          async () => new URL(distribution.url).origin
        ),
        null
      )
      const [folder, concurrent] = await Promise.all(
        ['win32', 'linux'].map((platform) =>
          installCs13(root, process.env.CS13_TEST_WON_BASE, assert.fail, platform)
        )
      )
      assert.equal(concurrent, folder)
      assert.equal(await supportedWonBase(folder), true)
      const wad = join(folder, 'cstrk13', 'cached.wad')
      assert.deepEqual(await readFile(wad), stock)
      assert.deepEqual(
        await readFile(join(folder, 'valve', 'cached.wad')),
        await readFile(join(process.env.CS13_TEST_WON_BASE, 'valve', 'cached.wad'))
      )
      await unlink(wad)
      const settingsPath = join(dataRoot, 'cs13-installation.json')
      await writeFile(settingsPath, JSON.stringify({ folderPath: folder, modDirectory: 'cstrk13' }))
      const service = new mod.exports.LegacyGameService({
        settingsPath,
        platform: 'win32',
        isBusy: () => false,
        chooseFolder: assert.fail,
        launch: assert.fail
      })
      assert.equal((await service.get()).value.installation.modDirectory, 'cstrk13')
      assert.deepEqual(await readFile(wad), stock)
      assert.equal((await stat(join(folder, 'cstrk13', 'cl_dlls', 'client.dll'))).size, 655360)
      assert.equal(await installCs13(root, join(root, 'old-profile'), assert.fail, 'win32'), folder)
      assert.equal(downloads, 1)
      // The report this covers: the installed game lost its version file.
      const metadata = join(folder, 'cstrk13', 'liblist.gam')
      const stockMetadata = await readFile(metadata)
      const own = join(folder, 'cstrk13', 'userconfig.cfg')
      await writeFile(own, 'player')
      await unlink(metadata)
      await assert.rejects(stat(metadata), { code: 'ENOENT' })
      assert.equal(await installCs13(root, null, assert.fail, 'win32'), folder)
      assert.deepEqual(await readFile(metadata), stockMetadata)
      assert.equal(await readFile(own, 'utf8'), 'player')
      assert.equal(downloads, 1)
    } finally {
      globalThis.fetch = originalFetch
      await rm(dataRoot, { recursive: true, force: true })
    }
  }
)
