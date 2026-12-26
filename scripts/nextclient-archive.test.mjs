/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { build } from 'esbuild'

// Six deflated text fixtures. hw.dll repeats "game" 100,000 times to exercise stream backpressure.
const zip = await readFile(new URL('./fixtures/nextclient-game.zip', import.meta.url))
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const temp = await mkdtemp(join(tmpdir(), 'nextclient-archive-test-'))
after(() => rm(temp, { recursive: true, force: true }))
const bundle = join(temp, 'archive.cjs')
await build({
  entryPoints: ['src/main/game/nextclient-archive.ts'],
  outfile: bundle,
  platform: 'node',
  format: 'cjs',
  bundle: true,
  plugins: [
    {
      name: 'fixture-compatibility',
      setup(builder) {
        builder.onLoad({ filter: /nextclient-compatibility\.json$/ }, () => ({
          loader: 'json',
          contents: JSON.stringify({ fixture: [hash('game')] })
        }))
      }
    }
  ]
})
const { installNextClientArchive: install, updateNextClientArchive } = createRequire(
  import.meta.url
)(bundle)
// A fork release served from a fixture, so fetch mocks only ever see the base game archive.
const fork = async (version, overrides = {}) => {
  const archive = await readFile(
    new URL(`./fixtures/nextclient-fork-${version}.zip`, import.meta.url)
  )
  const release = {
    tag: `2.6.0-test.${version}`,
    commit: 'a'.repeat(40),
    archiveUrl: 'https://example.test/fork.zip',
    archiveSha256: hash(archive),
    archiveSizeBytes: archive.length,
    clientMiniSha256: hash(version === 1 ? 'fork-one' : 'fork-two'),
    ...overrides
  }
  return {
    latest: async () => release,
    download: async (_release, path) => writeFile(path, archive, { flag: 'wx' })
  }
}
const installNextClientArchive = async (storage, distribution, ...rest) =>
  install(storage, distribution, await fork(1), ...rest)
const meta = {
  url: 'https://example.test/game.zip',
  sha256: hash(zip),
  sizeBytes: zip.length,
  unpackedBytes: 400020
}
const noop = () => {}

test('skips unavailable archives and retries a truncated transfer on another healthy region', async (t) => {
  const selected = 'https://na.16competitive.papamo.dev'
  const other = 'https://euw.16competitive.papamo.dev'
  const attempts = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { origin, pathname } = new URL(url)
    assert.equal(pathname, '/game.zip')
    if (options.method === 'HEAD')
      return new Response(null, {
        status: [selected, other].includes(origin) ? 200 : 404,
        headers: { 'Content-Length': String(zip.length) }
      })
    attempts.push(origin)
    return new Response(origin === selected ? zip.subarray(0, 20) : zip)
  })
  const controller = new AbortController()
  const folder = join(temp, 'retry')
  await assert.rejects(
    installNextClientArchive(
      folder,
      meta,
      ({ phase }) => {
        if (phase === 'extracting') controller.abort()
      },
      controller.signal,
      async () => selected
    ),
    { name: 'AbortError' }
  )
  assert.deepEqual(attempts, [selected, other])
  assert.deepEqual(await readdir(folder), [meta.sha256 + '.zip'])
  await installNextClientArchive(
    folder,
    meta,
    noop,
    new AbortController().signal,
    async () => selected
  )
  assert.deepEqual(attempts, [selected, other])
  assert.deepEqual(await readdir(folder), [meta.sha256])
})

test('cancelling a regional transfer never downloads from a second server', async (t) => {
  const attempts = []
  const controller = new AbortController()
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method === 'HEAD')
      return new Response(null, { headers: { 'Content-Length': String(zip.length) } })
    attempts.push(url)
    controller.abort()
    return new Response(zip)
  })
  const folder = join(temp, 'cancel-mirrors')
  await assert.rejects(
    installNextClientArchive(folder, meta, noop, controller.signal, async () => meta.url),
    { name: 'AbortError' }
  )
  assert.equal(attempts.length, 1)
  assert.deepEqual(await readdir(folder), [])
})

test('publishes an isolated verified game and reuses it offline', async (t) => {
  const folder = join(temp, 'complete')
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(zip))
  const phases = []
  const signal = new AbortController().signal
  const path = await installNextClientArchive(
    folder,
    meta,
    (event) => phases.push(event.phase),
    signal
  )
  assert.equal(path, join(await realpath(folder), meta.sha256))
  assert.deepEqual(phases, ['checking_source', 'downloading', 'extracting'])
  assert.equal(
    await readFile(join(path, 'hw.dll'), 'utf8').then((text) => text.slice(0, 4)),
    'game'
  )
  assert.equal(await readFile(join(path, 'cstrike.exe'), 'utf8'), 'fork-one-exe')
  assert.equal(
    await readFile(join(path, 'cstrike', 'cl_dlls', 'client_mini.dll'), 'utf8'),
    'fork-one'
  )
  assert.equal(await installNextClientArchive(folder, meta, noop, signal), path)
  assert.equal(fetch.mock.callCount(), 1)
  assert.deepEqual(await readdir(folder), [meta.sha256])
})

test('removes partial and cancelled downloads', async (t) => {
  const folder = join(temp, 'partial')
  t.mock.method(globalThis, 'fetch', async () => new Response(zip.subarray(0, zip.length - 1)))
  await assert.rejects(
    installNextClientArchive(folder, meta, noop, new AbortController().signal),
    /verification/
  )
  assert.deepEqual(await readdir(folder), [])
  const controller = new AbortController()
  await assert.rejects(
    installNextClientArchive(
      folder,
      meta,
      ({ phase }) => {
        if (phase === 'downloading') controller.abort()
      },
      controller.signal
    ),
    { name: 'AbortError' }
  )
  assert.deepEqual(await readdir(folder), [])
})

test('rejects unsafe Windows names and duplicate destinations before writing an entry', async (t) => {
  for (const name of ['../evil.exe', 'con/bad.exe', 'cstrike.ex.', 'config.cfg/', 'OTHER99.EXE']) {
    const folder = join(temp, 'unsafe')
    const archive = Buffer.from(zip.toString('latin1').replaceAll('cstrike.exe', name), 'latin1')
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(archive))
    await assert.rejects(
      installNextClientArchive(
        folder,
        { ...meta, sha256: hash(archive) },
        noop,
        new AbortController().signal
      )
    )
    assert.deepEqual(await readdir(folder), [])
    fetch.mock.restore()
  }
  const folder = join(temp, 'size')
  t.mock.method(globalThis, 'fetch', async () => new Response(zip))
  await assert.rejects(
    installNextClientArchive(
      folder,
      { ...meta, unpackedBytes: 19 },
      noop,
      new AbortController().signal
    )
  )
  assert.deepEqual(await readdir(folder), [])
})

test('needs a published fork release and refuses one that does not match its description', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(zip))
  const signal = new AbortController().signal
  const folder = join(temp, 'no-release')
  await assert.rejects(
    install(folder, meta, { latest: async () => null }, noop, signal),
    /No NextClient release/
  )
  await assert.rejects(
    install(folder, meta, await fork(1, { clientMiniSha256: hash('other') }), noop, signal),
    /does not match/
  )
  assert.deepEqual(await readdir(folder), [meta.sha256 + '.zip'])
})

test('updates only release files, in place, when the fork publishes a newer release', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(zip))
  const signal = new AbortController().signal
  const folder = join(temp, 'update')
  assert.equal(await updateNextClientArchive(folder, meta, await fork(2), signal), 'missing')
  const game = await install(folder, meta, await fork(1), noop, signal)
  const storage = await realpath(folder)
  assert.equal(await updateNextClientArchive(storage, meta, await fork(1), signal), 'current')
  assert.equal(
    await updateNextClientArchive(storage, meta, { latest: async () => null }, signal),
    'current'
  )
  // Player and bridge state an update must respectively keep and reset.
  const player = join(game, 'cstrike', 'player-file.txt')
  await writeFile(player, 'mine')
  await mkdir(join(game, '16competitive'))
  await writeFile(join(game, '16competitive', 'nextclient-install.json'), '{"ownsCosmetic":true}')
  await writeFile(join(game, 'papamo_cosmetic_module.dll'), 'module')
  await assert.rejects(
    updateNextClientArchive(
      storage,
      meta,
      await fork(2, { clientMiniSha256: hash('other') }),
      signal
    ),
    /does not match/
  )
  assert.equal(await readFile(join(game, 'cstrike.exe'), 'utf8'), 'fork-one-exe')
  assert.equal(await updateNextClientArchive(storage, meta, await fork(2), signal), 'updated')
  assert.equal(await readFile(join(game, 'cstrike.exe'), 'utf8'), 'fork-two-exe')
  assert.equal(
    await readFile(join(game, 'cstrike', 'cl_dlls', 'client_mini.dll'), 'utf8'),
    'fork-two'
  )
  assert.equal(await readFile(join(game, 'cstrike', 'resource', 'new.txt'), 'utf8'), 'fork-two')
  assert.equal(await readFile(player, 'utf8'), 'mine')
  assert.deepEqual(await readdir(join(game, '16competitive')), [])
  assert.equal((await readdir(game)).includes('papamo_cosmetic_module.dll'), false)
  assert.equal(await updateNextClientArchive(storage, meta, await fork(2), signal), 'current')
  assert.deepEqual(await readdir(storage), [meta.sha256])
})
