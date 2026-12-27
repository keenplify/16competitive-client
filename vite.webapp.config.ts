import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { cp, copyFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const packageVersion = (
  JSON.parse(readFileSync(resolve('package.json'), 'utf8')) as { version: string }
).version
// Compatibility follows helper sources/contracts. Launcher-only releases reuse
// the helper binary, so package.json must not change its expected fingerprint.
const webHelperFingerprint = createHash('sha256')
for (const source of [
  'web-helper/src/main.rs',
  'web-helper/src/lib.rs',
  'web-helper/src/settings_bridge.rs',
  'web-helper/src/goldsrc_cvars.rs',
  'src/shared/goldsrc-cvars.json',
  'web-helper/src/compatibility_report.rs',
  'web-helper/src/self_update.rs',
  'web-helper/src/tray.rs',
  'web-helper/src/branding.rs',
  'src/shared/partner-web-origins.json',
  'src/renderer/public/favicon-96x96.png',
  'web-helper/src/presence.rs',
  'web-helper/src/runtime.rs',
  'web-helper/src/assets.rs',
  'web-helper/src/native_bundle.rs',
  'web-helper/src/native_session.rs',
  'web-helper/src/philippines_lan.rs',
  'web-helper/src/music.rs',
  'web-helper/src/native_preferences.rs',
  'web-helper/src/session_authorization.rs',
  'web-helper/src/session_cleanup.rs',
  'web-helper/src/launch_diagnostics.rs',
  'web-helper/src/inspector.rs',
  'web-helper/src/native_voice/mod.rs',
  'web-helper/src/native_voice/audio.rs',
  'web-helper/src/native_voice/peer.rs',
  'web-helper/src/stickers.rs',
  'web-helper/src/session_mode.rs',
  'web-helper/src/winter_feed.rs',
  'web-helper/assets/16cwfeed1.spr',
  'web-helper/assets/cs16-stock-hud.txt',
  'web-helper/src/desktop_session.rs',
  'web-helper/src/admin_restart.rs',
  'web-helper/src/launch-notices.json',
  'web-helper/src/owned_game.rs',
  'web-helper/src/cs13_installation.rs',
  'web-helper/src/cs13_video.rs',
  'web-helper/src/cs13_menu_fix.rs',
  'resources/dxwnd/dxwnd.exe',
  'resources/dxwnd/dxwnd.dll',
  'web-helper/src/gtprotector.rs',
  'web-helper/src/startup_bridge.rs',
  'web-helper/src/steam_proton.rs',
  'web-helper/src/steam_ready.rs',
  'web-helper/src/linux_startup_notice.rs',
  'web-helper/src/linux_emulation.rs',
  'web-helper/src/compatibility.rs',
  'web-helper/src/partner.rs',
  'web-helper/src/managed_installations.rs',
  'web-helper/src/config_unlock.rs',
  'web-helper/assets/sticker-baker.js',
  'web-helper/src/notice_throttle.rs',
  'web-helper/src/windows_native.rs',
  'web-helper/src/authenticode.rs',
  'web-helper/src/hud_builds.rs',
  'web-helper/src/userconfig_handoff.rs',
  'web-helper/src/won_native.rs',
  'web-helper/Cargo.toml',
  'web-helper/Cargo.lock',
  'src/shared/web-game-launch-pattern.json',
  'src/shared/windows-client-exports.json',
  'src/shared/windows-goldclient-exports.json',
  'helper-release.json',
  'src/shared/discord-application.json'
]) {
  const bytes = readFileSync(resolve(source))
  // Release helpers embed the repository's LF text. A Windows PWA build may
  // have CRLF working files. Preserve exact bytes for the PNG and sprite.
  webHelperFingerprint.update(
    source.endsWith('.png') ||
      source.endsWith('.spr') ||
      source.endsWith('.exe') ||
      source.endsWith('.dll')
      ? bytes
      : bytes.toString('utf8').replace(/\r\n/g, '\n')
  )
}

const webAssets = {
  name: '16competitive-web-assets',
  async closeBundle(): Promise<void> {
    const output = resolve('dist-web')
    await mkdir(resolve(output, 'lobby-models'), { recursive: true })
    await cp(resolve('resources/lobby-models'), resolve(output, 'lobby-models'), {
      recursive: true
    })
    await copyFile(resolve('src/web/site.webmanifest'), resolve(output, 'site.webmanifest'))
    await copyFile(resolve('src/web/sw.js'), resolve(output, 'sw.js'))
  }
}

export default defineConfig({
  define: {
    __SIXTEEN_COMPETITIVE_VERSION__: JSON.stringify(packageVersion),
    __SIXTEEN_COMPETITIVE_HELPER_FINGERPRINT__: JSON.stringify(webHelperFingerprint.digest('hex'))
  },
  root: resolve('src/web'),
  base: './',
  publicDir: resolve('src/renderer/public'),
  resolve: {
    extensions: ['.mjs', '.mts', '.ts', '.tsx', '.js', '.jsx', '.json'],
    dedupe: ['react', 'react-dom', 'styled-components', 'three', 'react-dropzone'],
    alias: {
      '@renderer': resolve('src/renderer/src'),
      three: resolve('node_modules/three/build/three.module.js')
    }
  },
  plugins: [react(), tailwindcss(), webAssets],
  optimizeDeps: {
    exclude: ['three']
  },
  assetsInclude: ['**/*.mdl'],
  build: {
    outDir: resolve('dist-web'),
    emptyOutDir: true
  }
})
