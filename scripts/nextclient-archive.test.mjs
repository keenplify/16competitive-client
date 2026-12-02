/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, readdir, realpath, rm } from 'node:fs/promises'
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
const { installNextClientArchive } = createRequire(import.meta.url)(bundle)
const meta = {
  url: 'https://example.test/game.zip',
  sha256: hash(zip),
  sizeBytes: zip.length,
  unpackedBytes: 400020
}
const noop = () => {}

test('skips unavailable archives and retries a truncated transfer on another healthy region', async (t) => {
  const selected = 'https://na.16competitive.papamo.dev'
  const other = 'https://sa.16competitive.papamo.dev'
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
  assert.equal(await readFile(join(path, 'cstrike.exe'), 'utf8'), 'game')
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
