/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { tarHeader } from './package-goldsrc-base.mjs'

const temp = await mkdtemp(join(tmpdir(), 'nextclient-linux-test-'))
after(() => rm(temp, { recursive: true, force: true }))
const bundle = join(temp, 'linux.cjs')
await build({
  entryPoints: ['src/main/game/nextclient-linux.ts'],
  outfile: bundle,
  platform: 'node',
  format: 'cjs',
  bundle: true
})
const { installLinuxNextClient, updateLinuxNextClient } = createRequire(import.meta.url)(bundle)
const signal = new AbortController().signal
const noop = () => {}

const steam = join(temp, 'Half-Life')
for (const [path, text] of [
  ['hw.so', 'engine'],
  ['hl_linux', 'launcher'],
  ['cstrike/liblist.gam', 'game'],
  ['cstrike/config.cfg', 'player settings'],
  ['cstrike/maps/de_dust2.bsp', 'map'],
  ['cstrike/16competitive_join_keys.txt', 'launcher file'],
  ['valve/SAVE/quick.sav', 'save'],
  ['cstrike_downloads/x.wad', 'download']
]) {
  await mkdir(dirname(join(steam, path)), { recursive: true })
  await writeFile(join(steam, path), text)
}
const fork = (version) => {
  const files = [
    ['nextclient.sh', '#!/bin/bash'],
    ['cstrike.exe', `client-${version}`],
    ['nitro_api2.dll', 'nitro'],
    ['cstrike/cl_dlls/client_mini.dll', `mini-${version}`]
  ]
  const archive = gzipSync(
    Buffer.concat([
      ...files.flatMap(([path, text]) => [
        tarHeader(path, text.length),
        Buffer.from(text),
        Buffer.alloc(512 - (text.length % 512))
      ]),
      Buffer.alloc(1024)
    ])
  )
  const linux = {
    archiveUrl: 'https://example.test/linux.tar.gz',
    archiveSha256: createHash('sha256').update(archive).digest('hex'),
    archiveSizeBytes: archive.length
  }
  return {
    latest: async () => ({ tag: `2.6.0-test.${version}`, linux }),
    download: async (_archive, path) => writeFile(path, archive, { flag: 'wx' })
  }
}

test('builds a Linux copy from the Steam game and the fork release, then updates it', async () => {
  const storage = join(temp, 'storage')
  await assert.rejects(
    installLinuxNextClient(storage, join(steam, 'cstrike'), fork(1), noop, signal),
    /not a native Linux Half-Life folder/
  )
  await assert.rejects(
    installLinuxNextClient(
      storage,
      steam,
      { latest: async () => ({ tag: 'x', linux: null }) },
      noop,
      signal
    ),
    /No Linux NextClient release/
  )
  const script = await installLinuxNextClient(storage, steam, fork(1), noop, signal)
  const game = dirname(script)
  assert.equal(await readFile(join(game, 'hw.so'), 'utf8'), 'engine')
  assert.equal(await readFile(join(game, 'cstrike', 'maps', 'de_dust2.bsp'), 'utf8'), 'map')
  assert.equal(await readFile(join(game, 'cstrike.exe'), 'utf8'), 'client-1')
  const copied = await readdir(game, { recursive: true })
  for (const left of ['config.cfg', '16competitive_join_keys.txt', 'quick.sav', 'x.wad'])
    assert.equal(
      copied.some((path) => path.endsWith(left)),
      false,
      left
    )
  assert.equal(await installLinuxNextClient(storage, steam, fork(2), noop, signal), script)
  assert.equal(await updateLinuxNextClient(game, fork(1), signal), 'current')
  await writeFile(join(game, 'cstrike', 'player.txt'), 'mine')
  assert.equal(await updateLinuxNextClient(game, fork(2), signal), 'updated')
  assert.equal(await readFile(join(game, 'cstrike.exe'), 'utf8'), 'client-2')
  assert.equal(
    await readFile(join(game, 'cstrike', 'cl_dlls', 'client_mini.dll'), 'utf8'),
    'mini-2'
  )
  assert.equal(await readFile(join(game, 'cstrike', 'player.txt'), 'utf8'), 'mine')
  assert.equal(await updateLinuxNextClient(game, fork(2), signal), 'current')
  assert.equal((await readdir(storage)).length, 1)
})
