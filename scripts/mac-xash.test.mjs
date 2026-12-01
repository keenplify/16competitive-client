import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { macGameDataRoot, macLaunchArgs } from '../src/main/game/mac-xash.ts'

test('CS 1.6 selection resolves Steam libraries and standalone game data without a GoldSrc executable', async (t) => {
  const base = await mkdtemp(join(tmpdir(), 'mac xash-'))
  t.after(() => rm(base, { recursive: true, force: true }))
  const external = join(base, 'External Library')
  const game = join(external, 'steamapps/common/Half-Life')
  const cstrike = join(game, 'cstrike')
  await mkdir(cstrike, { recursive: true })
  await mkdir(join(game, 'valve'))
  await writeFile(join(cstrike, 'liblist.gam'), 'version "1.6"\r\n')
  await writeFile(join(cstrike, 'cstrike.wad'), 'data')
  await assert.rejects(macGameDataRoot(cstrike))
  await writeFile(join(game, 'valve/liblist.gam'), 'game "Half-Life"')
  const steam = join(base, 'Steam')
  await mkdir(join(steam, 'steamapps'), { recursive: true })
  await writeFile(join(steam, 'steamapps/libraryfolders.vdf'), '"path" "' + external + '"')
  for (const selected of [cstrike, game, external, steam, join(external, 'steamapps')]) {
    assert.equal(await macGameDataRoot(selected), await realpath(game))
  }
  assert.deepEqual(macLaunchArgs(game), ['-game', 'cstrike', '-rodir', game])
  await writeFile(join(cstrike, 'liblist.gam'), 'version "1.3"')
  await assert.rejects(macGameDataRoot(game))
})

test('manual admission retries the owning server through its ten-second grace period', async (t) => {
  const { requestMacMatchConnection } = await import('../src/main/game/mac-match-connection.ts')
  const started = performance.now()
  let attempts = 0
  const fixture = { host: '127.0.0.1', port: 27015, manualToken: 'test' }
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, 'https://host.example/matchmaking/matches/fixture/manual-connection')
    assert.equal(options.redirect, 'error')
    attempts++
    return performance.now() - started < 10_000
      ? Response.json({ error: 'MATCH_NOT_AVAILABLE' }, { status: 404 })
      : Response.json(fixture)
  })
  assert.deepEqual(
    await requestMacMatchConnection('https://host.example', 'fixture', 'test', () => {}),
    fixture
  )
  assert.ok(attempts > 1 && attempts <= 8)
})

test('Mac admission stops immediately on a protected match and stops retrying cancelled matches', async (t) => {
  const { requestMacMatchConnection } = await import('../src/main/game/mac-match-connection.ts')
  let current = true
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 403 }))
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- JavaScript fixture
  function launch() {
    return requestMacMatchConnection('https://host.example', 'fixture', 'test', () => {
      if (!current) throw new Error('cancelled')
    })
  }
  await assert.rejects(launch(), /protected/)
  assert.equal(request.mock.callCount(), 1)
  request.mock.mockImplementation(async () => {
    current = false
    return Response.json({ error: 'MATCH_NOT_AVAILABLE' }, { status: 404 })
  })
  await assert.rejects(launch(), /cancelled/)
  assert.equal(request.mock.callCount(), 2)
})
