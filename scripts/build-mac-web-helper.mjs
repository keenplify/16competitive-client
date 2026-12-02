// Package only the browser handoff process. No launcher renderer or account UI.
import { build as bundle } from 'esbuild'
import { build, Platform, Arch } from 'electron-builder'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { MAC_STANDALONE_HELPER_VERSION } from '../src/shared/web-helper-link.ts'

const stage = await mkdtemp(join(tmpdir(), '16c-mac-web-helper-'))
const output = resolve('dist/mac-web-helper')
try {
  await mkdir(output, { recursive: true })
  await bundle({
    entryPoints: ['src/main/mac-web-helper.ts'],
    outfile: join(stage, 'main.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node22',
    external: ['electron'],
    define: {
      'process.env.API_BASE_URL': JSON.stringify('https://16competitive.papamo.dev'),
      'process.env.MATCHMAKING_WS_URL': JSON.stringify(
        'wss://16competitive.papamo.dev/matchmaking/ws'
      )
    }
  })
  await writeFile(
    join(stage, 'package.json'),
    JSON.stringify({
      name: 'competitive16-web-helper',
      version: MAC_STANDALONE_HELPER_VERSION,
      description: 'Apple Silicon browser match helper for Counter-Strike 1.6',
      author: '1.6 Competitive',
      main: 'main.cjs'
    })
  )
  const electron = JSON.parse(await readFile('node_modules/electron/package.json', 'utf8'))
  await build({
    projectDir: stage,
    targets: Platform.MAC.createTarget(['dmg'], Arch.arm64),
    publish: 'never',
    config: {
      appId: 'com.keenplify.16competitive.webhelper',
      productName: '1.6 Competitive Web Helper',
      electronVersion: electron.version,
      directories: { output },
      extraResources: [{ from: resolve('resources/mac-web-helper'), to: '.', filter: ['trayTemplate*.png'] }],
      npmRebuild: false,
      files: ['main.cjs', 'package.json'],
      mac: {
        extendInfo: { LSUIElement: true },
        identity: process.env.CSC_NAME || '-',
        icon: resolve('build/icon.png'),
        category: 'public.app-category.utilities'
      },
      protocols: [
        { name: '1.6 Competitive standalone Web Helper', schemes: ['competitive16-helper'] }
      ],
      dmg: { artifactName: 'competitive16-web-helper-arm64.dmg' }
    }
  })
} finally {
  await rm(stage, { recursive: true, force: true })
}
