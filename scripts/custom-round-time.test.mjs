import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'

const source = await readFile(new URL('../src/main/custom-games.ts', import.meta.url), 'utf8')
const exports = {}
vm.runInNewContext(
  ts.transpileModule(
    source + '\nexport { validateSettings, validateSettingsUpdate, isRoundTime }',
    {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
    }
  ).outputText,
  {
    exports,
    require: (name) =>
      name === '../shared/custom-games'
        ? { isCustomGameMode: (value) => ['unrated', 'arena', 'ffa'].includes(value) }
        : {}
  }
)
const settings = { name: 'Custom match', mode: 'unrated', mapId: 'de_dust2' }

test('desktop custom game creation and updates preserve round time and default reset', () => {
  for (const roundTimeMinutes of [0.1, 1, 1.92, 2.5, 9, 60, null]) {
    assert.equal(
      exports.validateSettings({ ...settings, roundTimeMinutes }).roundTimeMinutes,
      roundTimeMinutes
    )
    assert.equal(
      exports.validateSettingsUpdate({ roundTimeMinutes }).roundTimeMinutes,
      roundTimeMinutes
    )
  }
  assert.equal('roundTimeMinutes' in exports.validateSettings(settings), false)
  assert.equal('roundTimeMinutes' in exports.validateSettingsUpdate({ name: 'Rename' }), false)
})

test('IPC rejects invalid round timers rather than forwarding or silently dropping them', () => {
  for (const roundTimeMinutes of [0, 0.09, 60.01, 2.555, NaN, Infinity, '2.5', {}, true]) {
    assert.throws(
      () => exports.validateSettings({ ...settings, roundTimeMinutes }),
      /Invalid round time/
    )
    assert.throws(() => exports.validateSettingsUpdate({ roundTimeMinutes }), /Invalid round time/)
    assert.equal(exports.isRoundTime(roundTimeMinutes), false)
  }
})

test('IPC preserves the Legacy Mode boolean and rejects coercible values', () => {
  for (const legacyMode of [true, false]) {
    assert.equal(exports.validateSettings({ ...settings, legacyMode }).legacyMode, legacyMode)
    assert.equal(exports.validateSettingsUpdate({ legacyMode }).legacyMode, legacyMode)
  }
  assert.equal('legacyMode' in exports.validateSettings(settings), false)
  for (const legacyMode of ['true', 1, 0, null, {}]) {
    assert.throws(
      () => exports.validateSettings({ ...settings, legacyMode }),
      /Invalid Legacy Mode/
    )
    assert.throws(() => exports.validateSettingsUpdate({ legacyMode }), /Invalid Legacy Mode/)
  }
})

test('desktop custom game creation and updates preserve freeze time and reject bad values', () => {
  for (const freezeTimeSeconds of [0, 3, 20, null]) {
    assert.equal(
      exports.validateSettings({ ...settings, freezeTimeSeconds }).freezeTimeSeconds,
      freezeTimeSeconds
    )
    assert.equal(
      exports.validateSettingsUpdate({ freezeTimeSeconds }).freezeTimeSeconds,
      freezeTimeSeconds
    )
  }
  for (const freezeTimeSeconds of [-1, 21, 2.5, '3'])
    assert.throws(() => exports.validateSettingsUpdate({ freezeTimeSeconds }), /Invalid freeze time/)
  assert.equal('freezeTimeSeconds' in exports.validateSettings(settings), false)
})
