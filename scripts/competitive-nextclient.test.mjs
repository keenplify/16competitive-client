/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const temp = await mkdtemp(join(tmpdir(), '16c-nextclient-test-'))
after(() => rm(temp, { recursive: true, force: true }))
const stock = 'fixture stock host'
/** @param {string} value @returns {string} */
const hash = (value) => createHash('sha256').update(value).digest('hex')
const output = join(temp, 'copy.mjs')
await build({
  entryPoints: ['src/main/game/competitive-nextclient.ts'],
  bundle: true,
  platform: 'node',
  outfile: output,
  format: 'esm',
  plugins: [
    {
      name: 'fixture-catalog',
      setup(builder) {
        builder.onLoad({ filter: /nextclient-compatibility\.json$/ }, () => ({
          contents: JSON.stringify({ fixture: [hash(stock)] }),
          loader: 'json'
        }))
      }
    }
  ]
})
const { competitiveNextClient } = await import(pathToFileURL(output).href)
const mini = join('cstrike', 'cl_dlls', 'client_mini.dll')
/** @returns {Promise<{source: string, storage: string, exe: string}>} */
async function fixture() {
  const source = await mkdtemp(join(temp, 'regular-'))
  const storage = await mkdtemp(join(temp, 'storage-'))
  await mkdir(dirname(join(source, mini)), { recursive: true })
  for (const path of [
    mini,
    'cstrike.exe',
    'hw.dll',
    'nitro_api2.dll',
    'cstrike/cl_dlls/client.dll'
  ])
    await writeFile(join(source, path), path === mini ? stock : 'game')
  return { source, storage, exe: join(source, 'cstrike.exe') }
}

test('regular updates and competitive DLL installation are independent in both directions', async () => {
  const { source, storage, exe } = await fixture()
  const [first, second] = await Promise.all([
    competitiveNextClient(exe, storage),
    competitiveNextClient(exe, storage)
  ])
  assert.equal(first, second)
  assert.deepEqual(await readdir(storage), [dirname(first).split(/[\\/]/).pop()])
  assert.notEqual(first, exe)
  const competitiveMini = join(dirname(first), mini)
  await writeFile(competitiveMini, 'signed host fixture')
  assert.equal(await readFile(join(source, mini), 'utf8'), stock)
  await writeFile(join(source, mini), 'regular update fixture')
  assert.equal(await competitiveNextClient(exe, storage), first)
  assert.equal(await competitiveNextClient(first, storage), first)
  assert.equal(await readFile(competitiveMini, 'utf8'), 'signed host fixture')
})

test('migrates a journaled install from its exact approved backup, excluding session files', async () => {
  const { source, storage, exe } = await fixture()
  const managed = join(source, '16competitive')
  await mkdir(managed)
  await writeFile(join(source, mini), 'old host')
  await writeFile(
    join(managed, 'nextclient-install.json'),
    JSON.stringify({ customMiniSha256: hash('old host'), originalMiniSha256: hash(stock) })
  )
  await writeFile(join(managed, 'nextclient-client-mini.original.dll'), stock)
  await writeFile(join(source, 'papamo_cosmetic_module.dll'), 'old cosmetic')
  const target = dirname(await competitiveNextClient(exe, storage))
  assert.equal(await readFile(join(target, mini), 'utf8'), stock)
  assert.equal(await readFile(join(source, mini), 'utf8'), 'old host')
  for (const name of ['16competitive', 'papamo_cosmetic_module.dll'])
    assert.ok(!(await readdir(target)).includes(name))
})

test('unknown originals fail closed and leave no partial install', async () => {
  const { source, storage, exe } = await fixture()
  await writeFile(join(source, mini), 'unknown')
  await assert.rejects(competitiveNextClient(exe, storage), /no approved/)
  assert.deepEqual(await readdir(storage), [])
})

test('a fork build is accepted only when the caller vouches for its client_mini', async () => {
  const { source, storage, exe } = await fixture()
  await writeFile(join(source, mini), 'fork host')
  await assert.rejects(
    competitiveNextClient(exe, storage, async () => false),
    /no approved/
  )
  const seen = []
  const game = await competitiveNextClient(
    exe,
    storage,
    async (sha256) => (seen.push(sha256), true)
  )
  assert.equal(await readFile(join(dirname(game), mini), 'utf8'), 'fork host')
  assert.equal(seen.length, 1)
  assert.match(seen[0], /^[a-f0-9]{64}$/)
})
