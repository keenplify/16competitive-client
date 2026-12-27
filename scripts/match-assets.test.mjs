/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import * as crypto from 'node:crypto'
import { tmpdir } from 'node:os'
import vm from 'node:vm'
import ts from 'typescript'
import {
  isBundledPingAssetPath,
  isFinishAssetPath,
  isTeammateTagAssetPath,
  BUNDLED_PING_ASSET_PATHS,
  versionedGameAssetHash
} from '../src/shared/game-asset-path.ts'
import { createCatalogDownloadHold } from '../src/shared/catalog-download-hold.ts'

const source = ts.transpileModule(
  await fs.readFile(new URL('../src/main/game/match-assets.ts', import.meta.url), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }
).outputText

async function harness(
  assets,
  bytes,
  failures = [],
  stickerAssets = [],
  matchArtwork = [],
  musicPreload,
  expectedToken = 'fixture-token'
) {
  const directory = await fs.mkdtemp(path.join(tmpdir(), '16c-smoke-loader-'))
  const root = path.join(directory, 'cstrike')
  await fs.mkdir(root)
  const requests = []
  const progress = []
  const context = vm.createContext({
    Buffer,
    URL,
    AbortSignal,
    AbortController,
    setTimeout: (callback) => {
      queueMicrotask(callback)
      return 0
    },
    process: { env: {} },
    console: {
      info: () => undefined,
      debug: () => undefined,
      warn: () => undefined,
      error: () => undefined
    },
    fetch: async (url, options) => {
      assert.equal(options.headers.authorization, 'Bearer ' + expectedToken)
      const target = new URL(url)
      requests.push(target)
      const failure = failures.shift()
      if (failure === 'network') throw new TypeError('fetch failed')
      if (typeof failure === 'number') return new Response('', { status: failure })
      if (target.pathname.endsWith('/manifest') || target.pathname.endsWith('/assets'))
        return Response.json({ assets, stickerAssets })
      // Deliberately omit Content-Length, as valid streamed regional responses may do.
      return new Response(typeof bytes === 'function' ? bytes(target) : bytes, { headers: { 'content-type': 'application/octet-stream' } })
    }
  })
  const dependencies = {
    './match-music-preload': {
      matchMusicAssets: () =>
        musicPreload ? [{ path: 'fixture.mp3', sha256: 'a'.repeat(64) }] : [],
      preloadMatchMusic: musicPreload ?? (async () => {})
    },
    './match-sticker-preload': { matchStickerArtwork: async () => matchArtwork },
    'node:crypto': crypto,
    'node:fs/promises': fs,
    'node:path': path,
    '../auth': { getSessionToken: () => 'fixture-token' },
    './shared-skin-storage': {
      prepareSkinStorage: async () => ({
        contentRoot: root,
        destination: async (asset) => path.join(root, asset)
      })
    },
    './sticker-image-cache': {
      cachedStickerImage: async (path) =>
        requests.push(new URL(`/fastdl/${path}`, 'https://backend.example.test'))
    },
    '../../shared/stickers': {
      stickerImagePath: (value) => {
        if (!/^media\/16competitive\/stickers\/[a-f0-9]{64}\/image\.png$/.test(value))
          throw new Error('Invalid sticker')
        return value
      }
    },
    '../../shared/catalog-download-hold': { createCatalogDownloadHold },
    '../../shared/game-asset-path': {
      isBundledPingAssetPath,
      isFinishAssetPath,
  isTeammateTagAssetPath,
      versionedGameAssetHash
    }
  }
  const module = new vm.SourceTextModule(source, { context })
  await module.link(async (name) => {
    const exports = dependencies[name]
    assert.ok(exports, `Unexpected dependency: ${name}`)
    return new vm.SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
      },
      { context }
    )
  })
  await module.evaluate()
  return {
    api: module.namespace,
    root,
    requests,
    progress,
    cleanup: () => fs.rm(directory, { recursive: true, force: true })
  }
}

const matchId = '12345678-1234-4123-8123-123456789abc'
// Small complete GoldSrc v2 sprite with a one-color palette and one 2x2 frame.
const sprite = Buffer.alloc(42 + 3 + 4 + 16 + 4)
sprite.write('IDSP')
sprite.writeInt32LE(2, 4)
sprite.writeInt32LE(2, 20)
sprite.writeInt32LE(2, 24)
sprite.writeInt32LE(1, 28)
sprite.writeUInt16LE(1, 40)
sprite.writeInt32LE(2, 57)
sprite.writeInt32LE(2, 61)
const sha256 = crypto.createHash('sha256').update(sprite).digest('hex')

test('CS 1.3 installs the server cue and missing map resources before reporting ready', async () => {
  const wave = Buffer.alloc(44)
  wave.write('RIFF')
  wave.write('WAVE', 8)
  const hash = crypto.createHash('sha256').update(wave).digest('hex')
  const cue = `sound/16competitive/cue/${hash.slice(0, 24)}/action.wav`
  const ambient = 'sound/glacier/wind.wav'
  const h = await harness(
    [
      { path: cue, sha256: hash },
      { path: ambient, sha256: hash, mapResource: true }
    ],
    wave
  )
  const start = () =>
    h.api.startMatchAssetPreload(
      matchId,
      'https://backend.example.test',
      (p) => h.progress.push(p),
      'cs13'
    )
  try {
    await start()
    assert.equal(h.progress.at(-1).status, 'ready')
    assert.equal(h.api.canUseMatchFastDlFallback(matchId), false)
    for (const file of [cue, ambient])
      assert.deepEqual(await fs.readFile(path.join(h.root, file)), wave)
    h.api.clearMatchAssetPreload(matchId)
    await fs.writeFile(path.join(h.root, ambient), 'player copy')
    await assert.rejects(start(), /Existing map resource differs/)
    assert.equal(await fs.readFile(path.join(h.root, ambient), 'utf8'), 'player copy')
  } finally {
    await h.cleanup()
  }
})

test(
  'optional music begins at Match Found without delaying readiness and remains cancellable afterward',
  { timeout: 5000 },
  async () => {
    let musicSignal
    let settle
    const h = await harness([], sprite, [], [], [], async (...args) => {
      musicSignal = args.at(-1)
      await new Promise((resolve) => {
        settle = resolve
      })
    })
    try {
      await h.api.startMatchAssetPreload(matchId, 'https://backend.example.test', (value) =>
        h.progress.push(value)
      )
      assert.ok(musicSignal, 'music starts before required readiness')
      assert.equal(h.progress.at(-1).status, 'ready')
      assert.equal(musicSignal.aborted, false)
      h.api.clearMatchAssetPreload(matchId)
      assert.equal(musicSignal.aborted, true)
    } finally {
      settle?.()
      await h.cleanup()
    }
  }
)

test('Mac browser handoff preloads the match with its own account token', async () => {
  const h = await harness([], sprite, [], [], [], undefined, 'browser-match-token')
  try {
    await h.api.startMatchAssetPreload(
      matchId,
      'https://backend.example.test',
      undefined,
      'cs16',
      'browser-match-token'
    )
    assert.ok(h.requests.some((url) => url.pathname.endsWith('/assets')))
  } finally {
    h.api.clearMatchAssetPreload(matchId)
    await h.cleanup()
  }
})

test('Match Found preload completes without preparing stickers', async () => {
  const artwork = `media/16competitive/stickers/${'a'.repeat(64)}/image.png`
  const h = await harness([], sprite, [], [], [artwork])
  try {
    await h.api.startMatchAssetPreload(matchId, 'https://backend.example.test', (progress) =>
      h.progress.push(progress)
    )
    assert.ok(!h.requests.some((url) => url.pathname === `/fastdl/${artwork}`))
    assert.equal(h.progress.at(-1).status, 'ready')
    assert.equal(h.progress.at(-1).completedFiles, 0)
    assert.equal(h.progress.at(-1).totalFiles, 0)
  } finally {
    await h.cleanup()
  }
})

test('the in-game download fallback opens once the map is verified, before the skins finish', async () => {
  const map = Buffer.alloc(200)
  map.writeInt32LE(30)
  const mapPath = 'maps/de_tuscan.bsp'
  const spritePath = 'sprites/16competitive/finish/v1/awardplate.spr'
  const digest = (value) => crypto.createHash('sha256').update(value).digest('hex')
  const states = []
  const h = await harness(
    [
      { path: mapPath, sha256: digest(map) },
      { path: spritePath, sha256: digest(sprite) }
    ],
    (target) => {
      const isMap = target.searchParams.get('path') === mapPath
      states.push([isMap ? 'map' : 'skin', h.api.isPreloadingMatchMap(matchId)])
      return isMap ? map : sprite
    }
  )
  try {
    await h.api.startMatchAssetPreload(matchId, 'https://backend.example.test')
    assert.deepEqual(states, [
      ['map', true],
      ['skin', false]
    ])
    assert.equal(h.api.canUseMatchFastDlFallback(matchId), true)
  } finally {
    await h.cleanup()
  }
})

test('a map that fails to download keeps the in-game fallback closed', async () => {
  const h = await harness(
    [{ path: 'maps/de_tuscan.bsp', sha256: 'a'.repeat(64) }],
    Buffer.from('not a map, but long enough to be read')
  )
  try {
    await assert.rejects(h.api.startMatchAssetPreload(matchId, 'https://backend.example.test'))
    assert.equal(h.api.isPreloadingMatchMap(matchId), true)
  } finally {
    await h.cleanup()
  }
})

test('a replayed match reuses both an in-flight and a completed asset preload', async () => {
  const h = await harness([], sprite, [], [], [])
  try {
    const start = () => h.api.startMatchAssetPreload(matchId, 'https://backend.example.test')
    const first = start()
    assert.equal(start(), first)
    await first
    const requests = h.requests.length
    await start()
    assert.equal(h.requests.length, requests)
  } finally {
    h.api.clearMatchAssetPreload(matchId)
    await h.cleanup()
  }
})

test('Music Kit manifests accept only their versioned audio WAV paths', () => {
  const hash = '47688106b8edd1ba59da8eeb9d5379a8'
  assert.equal(versionedGameAssetHash(`sound/16competitive/music/${hash}/audio.wav`), hash)
  for (const unsafe of [
    `sound/16competitive/music/${hash}/../audio.wav`,
    `/sound/16competitive/music/${hash}/audio.wav`,
    `sound\\16competitive\\music\\${hash}\\audio.wav`,
    `sound/16competitive/music/${hash.slice(0, 16)}/audio.wav`,
    `sound/16competitive/music/${hash.repeat(2)}/audio.wav`,
    `sound/16competitive/music/${hash}/other.wav`,
    `sound/16competitive/music/${hash}/audio.exe`,
    `sound/16competitive/knife/${hash}/audio.wav`
  ])
    assert.equal(versionedGameAssetHash(unsafe), null, unsafe)
})

test('Music Kit WAVs preload before launch, verify the full manifest hash and reuse the cache', async () => {
  const bytes = Buffer.alloc(48)
  bytes.write('RIFF')
  bytes.writeUInt32LE(40, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(22050, 24)
  bytes.writeUInt32LE(44100, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(4, 40)
  const hash = crypto.createHash('sha256').update(bytes).digest('hex')
  const asset = { path: `sound/16competitive/music/${hash.slice(0, 32)}/audio.wav`, sha256: hash }
  const h = await harness([asset], bytes)
  try {
    const preload = () =>
      h.api.startMatchAssetPreload(matchId, 'https://backend.example.test', (value) =>
        h.progress.push(value)
      )
    await preload()
    assert.deepEqual(await fs.readFile(path.join(h.root, asset.path)), bytes)
    assert.equal(h.progress.at(-1).status, 'ready')
    assert.ok(h.progress.some((p) => p.status === 'downloading'))
    h.progress.length = 0
    h.api.clearMatchAssetPreload(matchId)
    await preload()
    assert.ok(h.progress.some((p) => p.status === 'checking'))
    assert.ok(h.progress.every((p) => p.status !== 'downloading'))
    assert.equal(h.requests.filter((url) => url.pathname.endsWith('/file')).length, 1)
    await fs.writeFile(path.join(h.root, asset.path), Buffer.alloc(bytes.length))
    h.api.clearMatchAssetPreload(matchId)
    await preload()
    assert.deepEqual(await fs.readFile(path.join(h.root, asset.path)), bytes)
    assert.equal(h.requests.filter((url) => url.pathname.endsWith('/file')).length, 2)
  } finally {
    await h.cleanup()
  }
  const badHash = hash.slice(0, 32) + (hash[32] === '0' ? '1' : '0') + hash.slice(33)
  const corrupt = await harness([{ ...asset, sha256: badHash }], bytes)
  try {
    await assert.rejects(
      corrupt.api.startMatchAssetPreload(matchId, 'https://backend.example.test'),
      /integrity check failed/
    )
    assert.equal(await fs.stat(path.join(corrupt.root, asset.path)).catch(() => null), null)
  } finally {
    await corrupt.cleanup()
  }
})

test('allows the real default smoke path and versioned custom effects, rejecting path escapes and wrong types', () => {
  assert.equal(
    versionedGameAssetHash('sprites/16competitive/system/786058016e710e19/gas.spr'),
    '786058016e710e19'
  )
  assert.equal(
    versionedGameAssetHash(`sprites/16competitive/smokegrenade/${sha256.slice(0, 16)}/e.spr`),
    sha256.slice(0, 16)
  )
  for (const unsafe of [
    `sprites/16competitive/system/${sha256}/../gas.spr`,
    `/sprites/16competitive/system/${sha256}/gas.spr`,
    `sprites\\16competitive\\system\\${sha256}\\gas.spr`,
    `models/16competitive/system/${sha256}/gas.spr`,
    `sprites/16competitive/smokegrenade/${sha256}/gas.spr`,
    'sprites/gas_puff_01.spr'
  ])
    assert.equal(versionedGameAssetHash(unsafe), null, unsafe)
})

test('match preparation installs default and custom smoke sprites, verifies hashes, repairs corruption and reuses cache', async () => {
  const assets = [
    { path: `sprites/16competitive/system/${sha256.slice(0, 16)}/gas.spr`, sha256 },
    { path: `sprites/16competitive/smokegrenade/${sha256.slice(0, 16)}/e.spr`, sha256 }
  ]
  const h = await harness(assets, sprite)
  try {
    const run = () =>
      h.api.startMatchAssetPreload(matchId, 'https://backend.example.test', (value) =>
        h.progress.push(value)
      )
    await run()
    for (const asset of assets)
      assert.deepEqual(await fs.readFile(path.join(h.root, asset.path)), sprite)
    assert.equal(h.requests.filter((url) => url.pathname.endsWith('/file')).length, 2)
    assert.equal(h.progress.at(-1).status, 'ready')
    assert.equal(h.progress.at(-1).completedFiles, 2)
    h.api.clearMatchAssetPreload(matchId)
    await run()
    assert.equal(h.requests.filter((url) => url.pathname.endsWith('/file')).length, 2)
    await fs.writeFile(path.join(h.root, assets[0].path), Buffer.alloc(sprite.length))
    h.api.clearMatchAssetPreload(matchId)
    await run()
    assert.equal(h.requests.filter((url) => url.pathname.endsWith('/file')).length, 3)
    assert.deepEqual(await fs.readFile(path.join(h.root, assets[0].path)), sprite)
  } finally {
    await h.cleanup()
  }
})

test('ping and winner showcase resources are verified and cached before match readiness', async () => {
  for (const key of [...BUNDLED_PING_ASSET_PATHS, 'models/16competitive/finish/v2/gait.mdl', 'sprites/16competitive/finish/v1/compactplate.spr']) {
    const bytes = Buffer.alloc(64)
    bytes.write(key.endsWith('.mdl') ? 'IDST' : key.endsWith('.spr') ? 'IDSP' : 'RIFF')
    if (key.endsWith('.wav')) bytes.write('WAVE', 8)
    const hash = crypto.createHash('sha256').update(bytes).digest('hex')
    const h = await harness([{ path: key, sha256: hash }], bytes)
    try {
      const run = () =>
        h.api.startMatchAssetPreload(
          matchId,
          'https://backend.example.test',
          (value) => h.progress.push(value),
          'cs13'
        )
      await run()
      assert.deepEqual(await fs.readFile(path.join(h.root, key)), bytes)
      assert.equal(h.progress.at(-1).status, 'ready')
      assert.equal(h.requests.filter((url) => url.pathname.endsWith('/file')).length, 1)
      h.api.clearMatchAssetPreload(matchId)
      await run()
      assert.equal(h.requests.filter((url) => url.pathname.endsWith('/file')).length, 1)
    } finally {
      await h.cleanup()
    }
  }
})

test('fixed ping paths require full hashes and reject unknown or traversing paths before download', async () => {
  for (const asset of [
    { path: BUNDLED_PING_ASSET_PATHS[0] },
    { path: 'models/16competitive/ping/v2/unknown.mdl', sha256 },
    { path: 'models/16competitive/ping/v2/../ef_gundrop.mdl', sha256 }
  ]) {
    const h = await harness([asset], sprite)
    try {
      await assert.rejects(
        h.api.startMatchAssetPreload(matchId, 'https://backend.example.test'),
        /manifest is invalid|unsafe asset path/
      )
      assert.equal(h.requests.filter((url) => url.pathname.endsWith('/file')).length, 0)
    } finally {
      await h.cleanup()
    }
  }
})

test('catalog synchronization includes the default smoke sprite too', async () => {
  const asset = { path: `sprites/16competitive/system/${sha256.slice(0, 16)}/gas.spr`, sha256 }
  const h = await harness([asset], sprite)
  try {
    await h.api.startSkinAssetSync('https://backend.example.test', (value) =>
      h.progress.push(value)
    )
    assert.deepEqual(await fs.readFile(path.join(h.root, asset.path)), sprite)
    assert.equal(h.progress.at(-1).status, 'ready')
  } finally {
    await h.cleanup()
  }
})

test('mismatched manifest hashes and duplicate destinations never start downloads', async () => {
  const asset = { path: `sprites/16competitive/system/${sha256.slice(0, 16)}/gas.spr`, sha256 }
  for (const assets of [[{ ...asset, sha256: '0'.repeat(64) }], [asset, asset]]) {
    const h = await harness(assets, sprite)
    try {
      await assert.rejects(
        h.api.startMatchAssetPreload(matchId, 'https://backend.example.test'),
        /hash does not match|duplicate asset/
      )
      assert.equal(h.requests.filter((url) => url.pathname.endsWith('/file')).length, 0)
      assert.equal(
        h.progress.some((value) => value.status === 'ready'),
        false
      )
    } finally {
      await h.cleanup()
    }
  }
})

test('corrupt downloaded sprite bytes never reach the game directory or ready state', async () => {
  const asset = { path: `sprites/16competitive/system/${sha256.slice(0, 16)}/gas.spr`, sha256 }
  const corrupted = Buffer.from(sprite)
  corrupted[corrupted.length - 1] = 1
  const h = await harness([asset], corrupted)
  try {
    await assert.rejects(
      h.api.startMatchAssetPreload(matchId, 'https://backend.example.test'),
      /integrity check failed/
    )
    await assert.rejects(fs.stat(path.join(h.root, asset.path)), { code: 'ENOENT' })
    assert.equal(
      h.progress.some((value) => value.status === 'ready'),
      false
    )
  } finally {
    await h.cleanup()
  }
})

test('catalog retries transient connection and service errors then completes', async () => {
  const h = await harness([], Buffer.alloc(0), ['network', 503])
  try {
    await h.api.startSkinAssetSync('https://regional.example', (value) => h.progress.push(value))
    assert.equal(h.requests.length, 3)
    assert.equal(h.progress.at(-1).status, 'ready')
  } finally {
    await h.cleanup()
  }
})

test('catalog stops after three temporary failures', async () => {
  const h = await harness([], Buffer.alloc(0), [503, 503, 503, 503])
  try {
    await assert.rejects(
      h.api.startSkinAssetSync('https://regional.example', (value) => h.progress.push(value))
    )
    assert.equal(h.requests.length, 3)
    assert.equal(h.progress.at(-1).status, 'error')
  } finally {
    await h.cleanup()
  }
})

test('catalog does not retry authorization failures', async () => {
  const h = await harness([], Buffer.alloc(0), [403])
  try {
    await assert.rejects(h.api.startSkinAssetSync('https://regional.example', () => {}))
    assert.equal(h.requests.length, 1)
  } finally {
    await h.cleanup()
  }
})

test('early catalog preparation is reused by a later match without downloading the same assets', async () => {
  const asset = { path: `sprites/16competitive/system/${sha256.slice(0, 16)}/gas.spr`, sha256 }
  const h = await harness([asset], sprite)
  try {
    await h.api.startSkinAssetSync('https://backend.example.test', () => {})
    const before = h.requests.length
    await h.api.startMatchAssetPreload(matchId, 'https://backend.example.test')
    assert.deepEqual(
      h.requests.slice(before).map((url) => url.pathname),
      [`/matches/${matchId}/assets`]
    )
  } finally {
    await h.cleanup()
  }
})

test('the background catalog waits while a match is prepared or played, then continues', async () => {
  const sticker = {
    path: `media/16competitive/stickers/${'a'.repeat(64)}/image.png`,
    sha256: 'a'.repeat(64)
  }
  const h = await harness([], sprite, [], [sticker])
  const downloaded = () => h.requests.some((url) => url.pathname === `/fastdl/${sticker.path}`)
  try {
    await h.api.startMatchAssetPreload(matchId, 'https://backend.example.test')
    const catalog = h.api.startSkinAssetSync('https://backend.example.test', () => {})
    await new Promise((resolve) => setTimeout(resolve, 20))
    assert.equal(downloaded(), false)

    // Falling back to in-game downloads does not end the match.
    h.api.clearMatchAssetPreload(matchId, false)
    await new Promise((resolve) => setTimeout(resolve, 20))
    assert.equal(downloaded(), false)

    h.api.releaseCatalogDownloads(matchId)
    await catalog
    assert.equal(downloaded(), true)
  } finally {
    await h.cleanup()
  }
})

test('early catalog prepares sticker artwork and includes it in completion progress', async () => {
  const sticker = {
    path: `media/16competitive/stickers/${'a'.repeat(64)}/image.png`,
    sha256: 'a'.repeat(64)
  }
  const h = await harness([], sprite, [], [sticker])
  try {
    await h.api.startSkinAssetSync('https://backend.example.test', (value) =>
      h.progress.push(value)
    )
    assert.ok(h.requests.some((url) => url.pathname === `/fastdl/${sticker.path}`))
    assert.equal(h.progress.at(-1).status, 'ready')
    assert.equal(h.progress.at(-1).completedFiles, 1)
    assert.equal(h.progress.at(-1).totalFiles, 1)
  } finally {
    await h.cleanup()
  }
})

test('overlapping early preparation callers both receive completion from the shared download', async () => {
  const asset = { path: `sprites/16competitive/system/${sha256.slice(0, 16)}/gas.spr`, sha256 }
  const h = await harness([asset], sprite)
  const first = [],
    second = []
  try {
    await Promise.all([
      h.api.startSkinAssetSync('https://backend.example.test', (value) => first.push(value)),
      h.api.startSkinAssetSync('https://backend.example.test', (value) => second.push(value))
    ])
    assert.equal(first.at(-1).status, 'ready')
    assert.equal(second.at(-1).status, 'ready')
    assert.equal(h.requests.filter((url) => url.pathname.endsWith('/file')).length, 1)
  } finally {
    await h.cleanup()
  }
})

test('early catalog skips all kit WAVs from older APIs and reports the active file', async () => {
  const asset = { path: `sprites/16competitive/system/${sha256.slice(0, 16)}/gas.spr`, sha256 }
  const music = {
    path: `sound/16competitive/music/${'e'.repeat(32)}/audio.wav`,
    sha256: 'e'.repeat(64)
  }
  const h = await harness([music, asset], sprite)
  try {
    await h.api.startSkinAssetSync('https://backend.example.test', (value) =>
      h.progress.push(value)
    )
    assert.equal(h.requests.filter((url) => url.pathname.endsWith('/file')).length, 1)
    assert.ok(!h.requests.some((url) => url.searchParams.get('path') === music.path))
    assert.ok(
      h.progress.some((value) => value.currentFile === asset.path && value.completedFiles === 0)
    )
    assert.equal(h.progress.at(-1).status, 'ready')
    assert.equal(h.progress.at(-1).totalFiles, 1)
    assert.equal(h.progress.at(-1).currentFile, undefined)
    await assert.rejects(fs.stat(path.join(h.root, music.path)), { code: 'ENOENT' })
  } finally {
    await h.cleanup()
  }
})

test('teammate tag sprite paths are accepted and nothing beside them', () => {
  for (const path of [
    'sprites/16competitive/tag/v1/weapons.spr',
    'sprites/16competitive/tag/v1/health.spr',
    'sprites/16competitive/tag/v1/names/Keen_1.spr'
  ])
    assert.equal(isTeammateTagAssetPath(path), true, path)
  for (const path of [
    'sprites/16competitive/tag/v1/names/../weapons.spr',
    'sprites/16competitive/tag/v1/names/a b.spr',
    'sprites/16competitive/tag/v2/weapons.spr',
    'sprites/16competitive/tag/v1/weapons.mdl'
  ])
    assert.equal(isTeammateTagAssetPath(path), false, path)
})

test('Glacier accepts named Winter FFA models only under their matching digest', () => {
  const root = 'models/16competitive/winter/5a67015729612668/'
  assert.equal(versionedGameAssetHash(root + 'plain_5a670157.mdl'), '5a67015729612668')
  assert.equal(versionedGameAssetHash(root + 'splat.mdl'), '5a67015729612668')
  for (const name of ['plain_deadbeef.mdl', '../plain_5a670157.mdl', 'plain_5a670157.dll']) {
    assert.equal(versionedGameAssetHash(root + name), null)
  }
})
