import test from 'node:test'
import { build } from 'esbuild'
import { readyCheckTips } from '../src/renderer/src/features/matchmaking/tip-catalog.ts'
import assert from 'node:assert/strict'
import { useClassicMode } from '../src/renderer/src/features/settings/classic-mode.store.ts'
import { useNavigationStore } from '../src/renderer/src/features/navigation/navigation.store.ts'
import { readyCheckTranslations } from '../src/renderer/src/features/i18n/ready-check-translations.ts'

test('Classic Mode defaults off and ignores a stale refresh after a save or account switch', async () => {
  const { reset, refresh, save } = useClassicMode.getState()
  const pending = Promise.withResolvers()
  globalThis.window = { api: { auth: { classicMode: (value) => value ?? pending.promise } } }
  try {
    assert.equal(useClassicMode.getState().enabled, false)
    const loading = refresh()
    await save(true)
    pending.resolve(false)
    await loading
    assert.equal(useClassicMode.getState().enabled, true)
    const oldAccount = save(true)
    reset()
    await assert.rejects(oldAccount)
    assert.equal(useClassicMode.getState().enabled, false)
    window.api.auth.classicMode = async () => true
    await refresh()
    assert.equal(useClassicMode.getState().enabled, true)
    await assert.rejects(save(false))
    assert.equal(useClassicMode.getState().enabled, true)
    assert.equal(useClassicMode.getState().saving, false)
  } finally {
    reset()
    delete globalThis.window
  }
})

test('the banner shortcut opens Settings at the Classic Mode switch once', () => {
  const { openClassicModeSettings, clearSettingsTarget, navigate } = useNavigationStore.getState()
  navigate('store')
  openClassicModeSettings()
  assert.equal(useNavigationStore.getState().page, 'settings')
  assert.equal(useNavigationStore.getState().settingsTarget, 'classic')
  clearSettingsTarget()
  assert.equal(useNavigationStore.getState().page, 'settings')
  assert.equal(useNavigationStore.getState().settingsTarget, null)
  navigate('lobby')
})

test('every ready-check locale includes the setting, banner, feedback and commands', () => {
  const keys = Object.keys(readyCheckTranslations.en).filter((key) => key.startsWith('classic.'))
  for (const locale of Object.values(readyCheckTranslations)) {
    for (const { description, command } of readyCheckTips) {
      assert.ok(locale[description], description)
      if (command) assert.equal(locale[description].split('{{command}}').length, 2, description)
    }
    for (const key of keys) assert.ok(locale[key]?.trim(), key)
    assert.match(locale['classic.banner'], /\/classic off/)
  }
})

test('ready check filters commands by game, room rules, player counts and phase', async () => {
  const result = await build({
    entryPoints: ['src/renderer/src/features/matchmaking/ready-check-tips.ts'],
    platform: 'node',
    format: 'esm',
    bundle: true,
    write: false
  })
  const { readyCheckTip } = await import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
  )
  const teams = { teamA: [1, 2], teamB: [3, 4] }
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
  const commands = (mode, room = null, options = {}) =>
    new Set(
      Array.from(
        { length: 64 },
        (_, i) =>
          readyCheckTip({ matchId: String.fromCharCode(i + 48), mode, teams, ...options }, room)
            .command
      )
    )
  assert.deepEqual(commands('5v5'), new Set(['/classic', '/report', '/pause', '/w', null]))
  assert.deepEqual(commands('cs13_3v3'), new Set(['/pause', null]))
  assert.deepEqual(commands('ffa', {}), new Set(['/classic', '/report', '/w', null]))
  assert.deepEqual(
    commands('cs13_3v3', { technicalTimeouts: false, disableBreaks: true }),
    new Set([null])
  )
  assert.ok(commands('unrated', { classicMode: false }).has('/classic'))
  assert.ok(!commands('unrated', { classicMode: true }).has('/classic'))
  assert.ok(commands('cs13_3v3', {}).has('/break'))
  assert.ok(!commands('cs13_1v1', {}, { teams: { teamA: [1], teamB: [2] } }).has('/break'))
  assert.ok(commands('5v5', null, { dropIn: true, warmupPhase: 'WARMUP' }).has('/startearly'))
  assert.ok(!commands('5v5', null, { dropIn: true, warmupPhase: 'LIVE' }).has('/startearly'))
})
