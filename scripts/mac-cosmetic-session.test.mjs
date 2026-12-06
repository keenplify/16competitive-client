/* eslint-disable @typescript-eslint/explicit-function-return-type -- JavaScript runtime fixture. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as fs from 'node:fs/promises'
import * as crypto from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { gzipSync } from 'node:zlib'
import vm from 'node:vm'
import ts from 'typescript'
import { DEFAULT_CROSSHAIR, serializeCrosshairConfig } from '../src/shared/crosshair.ts'
import { writeLiveSessionFile } from '../src/main/game/live-session-file.ts'
import * as verifier from '../src/main/anticheat/helper-release-verifier.ts'

import * as music from '../src/main/game/match-music-preload.ts'
import { managedAssetDestination } from '../src/main/game/shared-model-directory.ts'

for (const windows of [false, true])
  test(`only an approved ${windows ? 'Windows' : 'Mac'} pair and current match member can start a native session`, async (t) => {
    const base = await fs.mkdtemp(join(tmpdir(), 'cosmetic-session-'))
    t.after(() => fs.rm(base, { force: true, recursive: true }))
    const game = join(await fs.realpath(base), 'runtime')
    const version = windows ? '0.1.112' : '1.0.0'
    const clientName = windows ? 'client_amd64.dll' : 'client_arm64.dylib.gz'
    const moduleName = windows ? 'papamo_cosmetic_module.dll' : 'libpapamo_xash_cosmetics.dylib.gz'
    const archive = windows ? (bytes) => bytes : gzipSync
    const source = windows
      ? join(base, 'approved-sdk', version)
      : join(game, 'resources/native/mac-arm64')
    const libs = join(game, 'cstrike/cl_dlls')
    const directory = join(game, 'session')
    await Promise.all([source, libs, directory].map((p) => fs.mkdir(p, { recursive: true })))
    // Exercise the same HUD update and serializer the signed module polls on disk.
    const overlaySource = await fs.readFile('src/main/game/scoreboard-overlay.ts', 'utf8')
    const ast = ts.createSourceFile('overlay.ts', overlaySource, ts.ScriptTarget.Latest, true)
    const overlay = ast.statements.find(
      (node) => ts.isClassDeclaration(node) && node.name.text === 'ScoreboardOverlaySession'
    )
    const methods = overlay.members.filter(
      (node) =>
        ts.isMethodDeclaration(node) &&
        ['updateMacHud', 'updateHudPreferences', 'updateCrosshair'].includes(node.name.getText(ast))
    )
    const writer = ast.statements.find(
      (node) =>
        ts.isVariableStatement(node) &&
        node.declarationList.declarations[0].name.getText(ast) === 'writeCrosshairConfig'
    )
    const hud = new vm.Script(
      ts.transpileModule(
        writer.getText(ast) +
          ';\n(class { ' +
          methods.map((node) => node.getText(ast)).join('\n') +
          ' })',
        { compilerOptions: { target: ts.ScriptTarget.ES2022 } }
      ).outputText
    ).runInNewContext({ join, serializeCrosshairConfig, writeLiveSessionFile })
    const cue = Buffer.from('RIFF fixture for a digest-bound WAV')
    const sha256 = crypto.createHash('sha256').update(cue).digest('hex')
    const cueAsset = {
      path: 'sound/16competitive/music/' + sha256.slice(0, 32) + '/audio.wav',
      sha256
    }
    await fs.writeFile(await managedAssetDestination(join(game, 'cstrike'), cueAsset.path), cue)
    const pair = crypto.generateKeyPairSync('ed25519')
    /** @returns {{fileName: string, sizeBytes: number, sha256: string}} */
    const descriptor = (fileName, bytes) => ({
      fileName,
      sizeBytes: bytes.length,
      sha256: crypto.createHash('sha256').update(bytes).digest('hex')
    })
    const client = Buffer.from('client-fixture'),
      mod = Buffer.from('cosmetic-fixture')
    const config = {
      privateMacCosmeticsVersion: '1.0.0',
      version,
      registryUrl: 'https://registry.test',
      publicKeyPem: pair.publicKey.export({ format: 'pem', type: 'spki' })
    }
    const manifest = JSON.stringify({
      schemaVersion: 1,
      version: config.version,
      platform: windows ? 'win' : 'darwin',
      arch: windows ? 'x64' : 'arm64',
      ...(windows
        ? {
            xashSdk: {
              [clientName]: descriptor(clientName, client),
              [moduleName]: descriptor(moduleName, mod)
            }
          }
        : {}),
      ...descriptor(windows ? 'game-inspector-win-x64.exe' : 'client_arm64.dylib', client),
      cosmeticModule: descriptor(
        windows ? 'papamo-cosmetic-module-win-x86.dll' : 'libpapamo_xash_cosmetics.dylib',
        mod
      )
    })
    const envelope = {
      manifest,
      signature: crypto.sign(null, Buffer.from(manifest), pair.privateKey).toString('base64')
    }
    for (const [file, bytes] of [
      ['manifest.json', JSON.stringify(envelope)],
      [clientName, archive(client)],
      [moduleName, archive(mod)]
    ])
      await fs.writeFile(join(source, file), bytes)
    const matchId = '12345678-1234-4123-8123-123456789abc'
    const host = '127.0.0.1',
      port = 27015
    let approved = false,
      member = true,
      stopped = 0,
      nextCheck,
      started = 0
    const context = vm.createContext({
      Buffer,
      URL,
      AbortSignal,
      AbortController,
      console,
      process: {
        platform: windows ? 'win32' : 'darwin',
        env: { SIXTEEN_WINDOWS_XASH: windows ? '1' : '' }
      },
      setTimeout: (fn) => {
        nextCheck = fn
        return 1
      },
      clearTimeout: () => {},
      fetch: async (url, options) => {
        assert.equal(options.redirect, 'error')
        if (url.hostname === 'registry.test') {
          assert.equal(options.headers, undefined)
          return Response.json(approved ? envelope : { error: 'revoked' })
        }
        assert.equal(options.headers.authorization, 'Bearer fixture')
        if (url.pathname.endsWith('/assets')) {
          assert.equal(options.headers['X-16C-Local-Music'], 'v1')
          return Response.json({ assets: [cueAsset], musicAssets: [] })
        }
        return Response.json(
          member ? { matchId, host, port, playerName: 'Player' } : { state: 'finished' }
        )
      }
    })
    const mocks = {
      electron: { app: { isPackaged: false, getAppPath: () => game } },
      '../../../helper-release.json': { default: config },
      '../anticheat/helper-release-verifier': verifier,
      '../../shared/web-helper-link': {
        allowedHelperApiOrigin: (origin) => origin === 'https://region.test'
      },
      './scoreboard-overlay': {
        ScoreboardOverlaySession: {
          start: async (...args) => {
            assert.equal(args[4], host + ':' + port)
            assert.equal(args.at(-1).token(), 'fixture')
            started++
            return Object.assign(new hud(), {
              directory,
              mac: args.at(-1),
              readSnapshot: () => ({}),
              syncKillCards: async () => {},
              stop: () => {
                stopped++
              }
            })
          }
        }
      },
      './match-music-preload': music,
      './shared-model-directory': { managedAssetDestination },
      './live-session-file': { writeLiveSessionFile: fs.writeFile },
      './voice-ptt': {
        prepareVoicePtt: () => {
          throw new Error('unexpected native voice')
        },
        goldSrcKeyCode: (key) => key.charCodeAt(0)
      }
    }
    const code = ts.transpileModule(
      await fs.readFile('src/main/game/mac-cosmetic-session.ts', 'utf8'),
      { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }
    ).outputText
    const module = new vm.SourceTextModule(code, { context })
    await module.link(async (name) => {
      const values = mocks[name] ?? (await import(name))
      return new vm.SyntheticModule(
        Object.keys(values),
        function () {
          for (const [key, val] of Object.entries(values)) this.setExport(key, val)
        },
        { context }
      )
    })
    await module.evaluate()
    /** @returns {Promise<object | null>} */
    const start = (partner) =>
      module.namespace.prepareMacCosmetics(
        {
          cs16ExecutablePath: join(game, 'xash3d'),
          cs16FolderPath: game,
          nextClientIntegrationEnabled: true,
          voicePttKeys: ['K', 'B'],
          playerPingKey: 'M',
          killCardsEnabled: true
        },
        matchId,
        'https://region.test',
        host,
        port,
        'fixture',
        () => {},
        undefined,
        partner
      )
    await assert.rejects(start(), /not approved/)
    approved = true
    member = false
    await assert.rejects(start(), /no longer authorized/)
    member = true
    await fs.writeFile(join(source, clientName), archive(Buffer.alloc(client.length)))
    await assert.rejects(start(), /hash or size|integrity check/)
    assert.equal(started, 0)
    assert.deepEqual(await fs.readdir(libs), [])
    await fs.writeFile(join(source, clientName), archive(client))
    const session = await start()
    const catalog = (await fs.readFile(join(session.directory, 'music-assets.tsv'), 'utf8'))
      .trimEnd()
      .split('\n')
    assert.deepEqual(catalog, [
      '#16c-music-v1',
      join(game, 'cstrike'),
      'sound/16competitive/music/bf3e2006c07d1c47471e4d45e61cb30d/audio.wav\tbf3e2006c07d1c47471e4d45e61cb30d7f8f2d8430e0fde95f8c3e6082029a33',
      cueAsset.path + '\t' + sha256
    ])
    assert.deepEqual(await fs.readFile(join(game, 'cstrike', session.clientLibrary)), client)
    assert.equal(
      await fs.readFile(join(directory, 'xash-stock-root'), 'utf8'),
      join(game, 'cstrike') + '\n'
    )
    const settings = {
      crosshair: { ...DEFAULT_CROSSHAIR, shareCode: undefined, color: '#123456' },
      customScoreboardEnabled: true,
      nextClientIntegrationEnabled: true,
      killCardsEnabled: true
    }
    const beforeEdit = structuredClone(settings.crosshair)
    await session.updateHud(settings)
    const profile = join(directory, 'crosshair.conf')
    assert.equal(await fs.readFile(profile, 'utf8'), serializeCrosshairConfig(beforeEdit))
    assert.deepEqual(settings.crosshair, beforeEdit)
    assert.equal(await fs.readFile(join(directory, 'scoreboard.disabled'), 'utf8'), '1\n')
    await assert.rejects(fs.access(join(directory, 'kill-cards.enabled')), { code: 'ENOENT' })
    await session.updateHud({ ...settings, killCardsEnabled: false })
    await assert.rejects(fs.access(join(directory, 'kill-cards.enabled')), { code: 'ENOENT' })
    member = false
    nextCheck()
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(stopped, 1)
    await session.updateHud({ ...settings, crosshair: DEFAULT_CROSSHAIR })
    assert.equal(await fs.readFile(profile, 'utf8'), serializeCrosshairConfig(beforeEdit))
    await session.stop()
    assert.deepEqual(await fs.readdir(libs), [])
    let present = false
    const partner = await start({
      username: 'Player',
      serverId: 's',
      connectionId: 'c',
      pages: async () => [],
      presence: async () => present
    })
    const flag = join(directory, 'papamovgui2-server.enabled')
    await assert.rejects(fs.stat(flag), { code: 'ENOENT' })
    nextCheck()
    await new Promise((resolve) => setImmediate(resolve))
    await assert.rejects(fs.stat(flag), { code: 'ENOENT' })
    present = true
    nextCheck()
    for (let i = 0; i < 25; i++) {
      if (await fs.stat(flag).catch(() => null)) break
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.equal(await fs.readFile(flag, 'utf8'), '1\n')
    const before = stopped
    present = false
    nextCheck()
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(stopped, before + 1)
    await partner.stop()
    assert.deepEqual(await fs.readdir(libs), [])
  })
