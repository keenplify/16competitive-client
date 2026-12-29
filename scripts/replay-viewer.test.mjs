import assert from 'node:assert/strict'
import { test } from 'node:test'
import { demoNetProtocol, replayFileKey, savedReplaysToDrop } from '../src/shared/replay-viewer.ts'

test('replay viewer accepts only the game files it draws', () => {
  assert.equal(replayFileKey('maps/de_dust2.bsp'), 'maps/de_dust2.bsp')
  assert.equal(replayFileKey('Models\\Player\\GIGN\\gign.mdl'), 'models/player/gign/gign.mdl')
  assert.equal(replayFileKey('gfx/env/DESbk.tga'), 'gfx/env/desbk.tga')
  assert.equal(replayFileKey('decals.wad'), 'decals.wad')
  // The HUD's sprite layouts, and no other text file.
  assert.equal(replayFileKey('sprites/hud.txt'), 'sprites/hud.txt')
  assert.equal(replayFileKey('sprites/weapon_ak47.txt'), 'sprites/weapon_ak47.txt')
  assert.equal(replayFileKey('sound/sentences.txt'), 'sound/sentences.txt')
  assert.equal(replayFileKey('sound/other.txt'), null)
  assert.equal(replayFileKey('sprites/other.txt'), null)
  assert.equal(replayFileKey('motd.txt'), null)
  assert.equal(replayFileKey('sprites/../hud.txt'), null)
  for (const path of [
    'config.cfg',
    'userconfig.cfg',
    'maps/../config.cfg',
    'cl_dlls/client.dll',
    '/maps/a.bsp',
    'models//a.mdl',
    'gfx/a.tga',
    'maps/a.res',
    42
  ])
    assert.equal(replayFileKey(path), null, String(path))
})

test('replay viewer reads the network protocol of a GoldSrc demo', () => {
  const bytes = new Uint8Array(600)
  bytes.set(new TextEncoder().encode('HLDEMO'), 0)
  new DataView(bytes.buffer).setUint32(12, 48, true)
  assert.equal(demoNetProtocol(bytes), 48)
  assert.equal(demoNetProtocol(bytes.subarray(0, 100)), null)
  assert.equal(demoNetProtocol(new Uint8Array(600)), null)
})

test('the HUD log sits beside the demo download on the same node', async () => {
  const { replayHudUrl } = await import('../src/shared/replay-viewer.ts')
  const id = 'c846dfed-e92c-4b79-b32f-4e62ff00cd85'
  assert.equal(
    replayHudUrl(new URL(`https://sg.example/profile/matches/${id}/demo/file`))?.href,
    `https://sg.example/profile/matches/${id}/demo/hud`
  )
  assert.equal(replayHudUrl(new URL(`https://sg.example/profile/matches/${id}/demo/archive`)), null)
})

test('saved replays beyond the limit are dropped, least recently watched first', () => {
  const saved = [
    { matchId: 'old', usedAt: 1 },
    { matchId: 'newest', usedAt: 9 },
    { matchId: 'older', usedAt: 2 },
    { matchId: 'new', usedAt: 5 }
  ]
  assert.deepEqual(savedReplaysToDrop(saved, 2, { now: 10 }), ['older', 'old'])
  assert.deepEqual(savedReplaysToDrop(saved, 4, { now: 10 }), [])
  assert.deepEqual(savedReplaysToDrop(saved, 0, { now: 10 }).length, 4)
  assert.deepEqual(savedReplaysToDrop([], 20), [])
})

test('a recording loads the files of its own game version', async () => {
  const { isReplayGame, replayGameOfProtocol, replayServerFilePath } =
    await import('../src/shared/replay-viewer.ts')
  assert.equal(replayGameOfProtocol(45), 'cs13')
  assert.equal(replayGameOfProtocol(47), 'cs16')
  assert.equal(replayGameOfProtocol(48), 'cs16')
  assert.equal(replayGameOfProtocol(null), 'cs16')
  assert.equal(
    replayServerFilePath('models/player/gign/gign.mdl', 'cs13'),
    '/replay-files/models/player/gign/gign.mdl?game=cs13'
  )
  assert.equal(replayServerFilePath('maps/de_dust.bsp', 'cs16'), '/replay-files/maps/de_dust.bsp')
  assert.equal(isReplayGame('cs13'), true)
  assert.equal(isReplayGame('cs15'), false)
  assert.equal(isReplayGame(undefined), false)
})

test('saved replays not opened for a month are dropped', () => {
  const day = 24 * 60 * 60 * 1000
  const now = 100 * day
  const saved = [
    { matchId: 'today', usedAt: now },
    { matchId: 'four-weeks', usedAt: now - 29 * day },
    { matchId: 'five-weeks', usedAt: now - 31 * day },
    { matchId: 'never', usedAt: 0 }
  ]
  assert.deepEqual(savedReplaysToDrop(saved, 20, { now }), ['five-weeks', 'never'])
  // The player's own number of days replaces the month.
  assert.deepEqual(savedReplaysToDrop(saved, 20, { now, keepDays: 60 }), ['never'])
  assert.deepEqual(savedReplaysToDrop(saved, 20, { now, keepDays: 7 }), [
    'four-weeks',
    'five-weeks',
    'never'
  ])
  // The count limit still applies to the ones young enough to keep.
  assert.deepEqual(savedReplaysToDrop(saved, 1, { now }), ['four-weeks', 'five-weeks', 'never'])
})

test('a storage over its limit drops the oldest saved replays, never the newest', async () => {
  const { bytesOverStorageLimit, parseReplayStorage, storageUsedPercent } =
    await import('../src/shared/replay-viewer.ts')
  const saved = [
    { matchId: 'a', usedAt: 4, bytes: 100 },
    { matchId: 'b', usedAt: 3, bytes: 100 },
    { matchId: 'c', usedAt: 2, bytes: 100 },
    { matchId: 'd', usedAt: 1, bytes: 100 }
  ]
  const at = { now: 10 }
  assert.deepEqual(savedReplaysToDrop(saved, 20, { ...at, bytesToFree: 0 }), [])
  assert.deepEqual(savedReplaysToDrop(saved, 20, { ...at, bytesToFree: 1 }), ['d'])
  assert.deepEqual(savedReplaysToDrop(saved, 20, { ...at, bytesToFree: 150 }), ['c', 'd'])
  // Nothing the replays hold can cover it: all but the newest go.
  assert.deepEqual(savedReplaysToDrop(saved, 20, { ...at, bytesToFree: 1e12 }), ['b', 'c', 'd'])
  // What the count limit already drops counts toward the bytes.
  assert.deepEqual(savedReplaysToDrop(saved, 3, { ...at, bytesToFree: 100 }), ['d'])

  assert.equal(storageUsedPercent(1000, 250), 75)
  assert.equal(storageUsedPercent(0, 0), null)
  assert.equal(storageUsedPercent(100, 200), null)
  assert.equal(bytesOverStorageLimit(1000, 250, 80), 0)
  assert.equal(bytesOverStorageLimit(1000, 100, 80), 100)
  assert.equal(bytesOverStorageLimit(0, 0, 80), 0)

  assert.deepEqual(parseReplayStorage(null), { keepDays: 30, storageLimitPercent: 80 })
  assert.deepEqual(parseReplayStorage({ keepDays: 7, storageLimitPercent: 95 }), {
    keepDays: 7,
    storageLimitPercent: 95
  })
  assert.deepEqual(parseReplayStorage({ keepDays: 5, storageLimitPercent: '90' }), {
    keepDays: 30,
    storageLimitPercent: 80
  })
})

test('service game files are found in a demo at any bit alignment', async () => {
  const { demoCustomFileKeys, isCustomGameFile, customFileHashPrefix } =
    await import('../src/shared/demo-custom-files.ts')
  // JavaScript test helpers; TypeScript return annotations are not valid in .mjs.
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
  const text = (value) => [...Buffer.from(value, 'latin1')]
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
  const bits = (bytes, shift) => {
    const out = new Uint8Array(bytes.length + 1)
    bytes.forEach((byte, index) => {
      out[index] |= (byte << shift) & 0xff
      out[index + 1] |= byte >> (8 - shift)
    })
    return [...out]
  }
  const demo = new Uint8Array([
    1,
    2,
    3,
    ...text('sprites/16competitive/tag/v1/names/harlo.spr\0'),
    9,
    ...bits(text('models/16competitive/ak47/0e4d67c369bf2fd6/v.mdl\0'), 4),
    ...bits(text('sprites/16competitive/tag/v1/weapons.spr\0'), 3),
    ...text('models/16competitive/../../cl_dlls/client.mdl\0'),
    ...text('models/16competitive/a//b.mdl\0'),
    ...text('models/16competitive/plugin.dll\0'),
    ...text('models/v_ak47.mdl\0'),
    ...text('sprites/16competitive/tag/v1/names/harlo.spr\0')
  ])
  assert.deepEqual(demoCustomFileKeys(demo), [
    'models/16competitive/ak47/0e4d67c369bf2fd6/v.mdl',
    'sprites/16competitive/tag/v1/names/harlo.spr',
    'sprites/16competitive/tag/v1/weapons.spr'
  ])
  assert.deepEqual(demoCustomFileKeys(new Uint8Array(0)), [])
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
  const file = (magic) => new Uint8Array([...text(magic), ...new Array(60).fill(0)])
  assert.equal(isCustomGameFile('sprites/16competitive/a.spr', file('IDSP')), true)
  assert.equal(isCustomGameFile('models/16competitive/a.mdl', file('IDST')), true)
  assert.equal(isCustomGameFile('models/16competitive/a.mdl', file('IDSP')), false)
  assert.equal(isCustomGameFile('sprites/16competitive/a.spr', file('MZ\0\0')), false)
  assert.equal(
    customFileHashPrefix('models/16competitive/ak47/0e4d67c369bf2fd6/v.mdl'),
    '0e4d67c369bf2fd6'
  )
  assert.equal(customFileHashPrefix('sprites/16competitive/tag/v1/names/harlo.spr'), null)
})

test('Classic Mode swaps skin files for the stock model and leaves other files alone', async () => {
  const { classicReplayFile } = await import('../src/shared/replay-viewer.ts')
  assert.equal(
    classicReplayFile('models/16competitive/ak47/0e4d67c369bf2fd6/p.mdl'),
    'models/p_ak47.mdl'
  )
  assert.equal(classicReplayFile('models/16competitive/mp5navy/184_v3/v.mdl'), 'models/v_mp5.mdl')
  assert.equal(classicReplayFile('models/16competitive/knife/a1/w.mdl'), 'models/w_knife.mdl')
  assert.equal(
    classicReplayFile('models/16competitive/player_ct/a1/p.mdl'),
    'models/player/urban/urban.mdl'
  )
  for (const path of [
    'models/p_ak47.mdl',
    'models/player/leet/leet.mdl',
    'models/16competitive/system/a1/v.mdl',
    'models/16competitive/ffa_hat/a1/p.mdl',
    'models/16competitive/ping/ping.mdl',
    'maps/de_dust2.bsp'
  ])
    assert.equal(classicReplayFile(path), null, path)
})
