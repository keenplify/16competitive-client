import assert from 'node:assert/strict'
import { test } from 'node:test'
import { demoNetProtocol, replayFileKey } from '../src/shared/replay-viewer.ts'

test('replay viewer accepts only the game files it draws', () => {
  assert.equal(replayFileKey('maps/de_dust2.bsp'), 'maps/de_dust2.bsp')
  assert.equal(replayFileKey('Models\\Player\\GIGN\\gign.mdl'), 'models/player/gign/gign.mdl')
  assert.equal(replayFileKey('gfx/env/DESbk.tga'), 'gfx/env/desbk.tga')
  assert.equal(replayFileKey('decals.wad'), 'decals.wad')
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
