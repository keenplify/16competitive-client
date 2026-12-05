import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'

test('concurrent loadout reads share one recovery and authorization failures are final', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'loadout-route-'))
  const originalFetch = globalThis.fetch
  try {
    const outfile = join(dir, 'skins.cjs')
    const mocks = {
      './auth': "export const getSessionToken=()=>'test';export const clearSessionToken=()=>{}",
      './matchmaking':
        "export const matchmakingConnection={getActiveApiUrl:()=>'https://active.test'}",
      './matchmaking-regions':
        "export const resolvePreferredMatchmakingApiUrl=async failed=>{if(failed!=='https://active.test')throw Error('wrong origin');return 'https://recovered.test'}",
      electron: 'export const shell={},app={},BrowserWindow={},screen={},dialog={},safeStorage={}'
    }
    await build({
      entryPoints: ['src/main/skins.ts'],
      outfile,
      bundle: true,
      platform: 'node',
      format: 'cjs',
      plugins: [
        {
          name: 'loadout-fixtures',
          setup(b) {
            b.onResolve({ filter: /.*/ }, (a) =>
              Object.hasOwn(mocks, a.path) ? { path: a.path, namespace: 'fixture' } : undefined
            )
            b.onLoad({ filter: /.*/, namespace: 'fixture' }, (a) => ({ contents: mocks[a.path] }))
          }
        }
      ]
    })
    const { getOwnedSkins } = createRequire(import.meta.url)(outfile)
    const urls = []
    globalThis.fetch = async (url) => {
      urls.push(url)
      if (new URL(url).host === 'active.test') throw new TypeError('network failure')
      return Response.json([])
    }
    assert.deepEqual(await Promise.all([getOwnedSkins('cs16'), getOwnedSkins('cs16')]), [[], []])
    assert.deepEqual(urls, [
      'https://active.test/skins/mine?gameVersion=cs16',
      'https://recovered.test/skins/mine?gameVersion=cs16'
    ])
    let calls = 0
    globalThis.fetch = async () => {
      calls++
      return Response.json({}, { status: 401 })
    }
    await assert.rejects(getOwnedSkins('cs16'), /session expired/)
    assert.equal(calls, 1)
  } finally {
    globalThis.fetch = originalFetch
    await rm(dir, { recursive: true, force: true })
  }
})
