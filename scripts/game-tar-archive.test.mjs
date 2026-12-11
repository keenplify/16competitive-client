/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { gzipSync, zstdCompressSync } from 'node:zlib'
import { build } from 'esbuild'
import { tarHeader } from './package-goldsrc-base.mjs'

const temp = await mkdtemp(join(tmpdir(), 'game-tar-test-'))
after(() => rm(temp, { recursive: true, force: true }))
const bundle = join(temp, 'archive.cjs')
await build({
  entryPoints: ['src/main/game/managed-game-archive.ts'],
  outfile: bundle,
  platform: 'node',
  format: 'cjs',
  bundle: true
})
const { extractGameTar } = createRequire(import.meta.url)(bundle)
const signal = new AbortController().signal

const entry = (path, text, header = tarHeader(path, Buffer.byteLength(text))) =>
  Buffer.concat([
    header,
    Buffer.from(text),
    Buffer.alloc((512 - (Buffer.byteLength(text) % 512)) % 512)
  ])
const archive = (...parts) => zstdCompressSync(Buffer.concat([...parts, Buffer.alloc(1024)]))
let count = 0
const unpack = async (bytes, total, options = {}) => {
  const path = join(temp, `${(count += 1)}.tar.zst`)
  const root = join(temp, `${count}`)
  await writeFile(path, bytes)
  await extractGameTar(path, root, total, signal, {
    compression: 'zstd',
    exactSize: true,
    keepExecutable: false,
    ...options
  })
  return root
}
const deep = `valve/${'d'.repeat(60)}/${'e'.repeat(60)}/file.txt`

test('unpacks plain files, long paths and empty files', async () => {
  const large = 'x'.repeat(300_000)
  const root = await unpack(
    archive(
      entry('hw.dll', large),
      entry('cstrike/liblist.gam', 'game'),
      entry(deep, ''),
      entry('a.txt', 'a')
    ),
    large.length + 5
  )
  assert.equal(await readFile(join(root, 'hw.dll'), 'utf8'), large)
  assert.equal(await readFile(join(root, 'cstrike', 'liblist.gam'), 'utf8'), 'game')
  assert.equal(await readFile(join(root, deep), 'utf8'), '')
  assert.deepEqual((await readdir(root)).sort(), ['a.txt', 'cstrike', 'hw.dll', 'valve'])
})

test('rejects unsafe names, config.cfg, duplicates and entries that are not plain files', async () => {
  const forged = (name) => {
    const header = tarHeader('placeholder.txt', 1)
    header.fill(0, 0, 100)
    header.write(name, 0)
    header.write('        ', 148)
    header.write(
      header
        .reduce((sum, byte) => sum + byte, 0)
        .toString(8)
        .padStart(6, '0') + '\0 ',
      148
    )
    return entry(name, 'x', header)
  }
  const link = tarHeader('link.txt', 0)
  link.write('2', 156)
  for (const bad of [
    archive(forged('../evil.exe')),
    archive(forged('con/bad.exe')),
    archive(forged('cstrike/config.cfg')),
    archive(forged('C:/evil.exe')),
    archive(entry('a.txt', 'x'), entry('A.TXT', 'x')),
    archive(link)
  ])
    await assert.rejects(unpack(bad, 2), /Unsafe game archive entry/)
})

test('rejects archives whose size, checksum or ending is wrong', async () => {
  const good = Buffer.concat([entry('a.txt', 'abc'), Buffer.alloc(1024)])
  await assert.rejects(unpack(zstdCompressSync(good), 2), /Invalid game archive contents/)
  await assert.rejects(unpack(zstdCompressSync(good), 4), /Incomplete game archive/)
  await assert.rejects(
    unpack(zstdCompressSync(good.subarray(0, 600)), 3),
    /Incomplete game archive/
  )
  await assert.rejects(
    unpack(zstdCompressSync(entry('a.txt', 'abc')), 3),
    /Incomplete game archive/
  )
  const corrupt = Buffer.from(good)
  corrupt[0] ^= 1
  await assert.rejects(unpack(zstdCompressSync(corrupt), 3), /Unsafe game archive entry/)
  await assert.rejects(unpack(Buffer.from('not zstd'), 3))
})

test('unpacks a gzip archive in GNU layout with directories and an unpinned size', async () => {
  const directory = (name) => {
    const header = tarHeader('placeholder', 0)
    header.fill(0, 0, 100)
    header.write(name, 0)
    header.write('5', 156)
    header.write('        ', 148)
    header.write(
      header
        .reduce((sum, byte) => sum + byte, 0)
        .toString(8)
        .padStart(6, '0') + '\0 ',
      148
    )
    return header
  }
  const renamed = (name, text) => {
    const header = tarHeader('placeholder', Buffer.byteLength(text))
    header.fill(0, 0, 100)
    header.write(name, 0)
    header.write('0000755\0', 100)
    header.write('        ', 148)
    header.write(
      header
        .reduce((sum, byte) => sum + byte, 0)
        .toString(8)
        .padStart(6, '0') + '\0 ',
      148
    )
    return entry(name, text, header)
  }
  const bytes = gzipSync(
    Buffer.concat([
      directory('./'),
      directory('./cstrike/'),
      renamed('./nextclient.sh', '#!/bin/bash'),
      renamed('./cstrike/file.txt', 'text'),
      Buffer.alloc(1024)
    ])
  )
  const root = await unpack(bytes, 1000, {
    compression: 'gzip',
    exactSize: false,
    keepExecutable: true
  })
  assert.equal(await readFile(join(root, 'nextclient.sh'), 'utf8'), '#!/bin/bash')
  assert.equal(await readFile(join(root, 'cstrike', 'file.txt'), 'utf8'), 'text')
  await assert.rejects(
    unpack(bytes, 10, { compression: 'gzip', exactSize: false, keepExecutable: true }),
    /Invalid game archive contents/
  )
})
