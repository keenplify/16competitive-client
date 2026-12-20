/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const nsis = readFileSync(new URL('../build/partner-attribution.nsh', import.meta.url), 'utf8')
const builder = readFileSync(new URL('../electron-builder.yml', import.meta.url), 'utf8')
const uninstaller = nsis.slice(nsis.indexOf('!ifdef BUILD_UNINSTALLER'))
const macro = (name) => {
  const start = uninstaller.indexOf(`!macro ${name}`)
  assert.ok(start >= 0, name)
  return uninstaller.slice(start, uninstaller.indexOf('!macroend', start))
}

test('uninstalling asks before deleting local data, and updates never ask', () => {
  const init = macro('customUnInit')
  // One-click uninstallers go silent after their own confirmation, so the
  // question cannot wait for the uninstall section.
  assert.match(init, /GetOptions\} \$R0 "\/S"/)
  assert.match(init, /AndIfNot\} \$\{isUpdated\}/)
  assert.match(init, /SetSilent normal[\s\S]*MB_DEFBUTTON2[\s\S]*SetSilent silent/)
  assert.equal((init.match(/StrCpy \$1 "/g) ?? []).length, 8)
  assert.match(macro('customUnInstall'), /\$\{If\} \$clearLocalData == 1/)
})

test('local data is removed without following junctions', () => {
  const remove = macro('customUnInstall')
  // NSIS RMDir /r deletes the contents of junction targets; game copies in
  // userData link their models folders to shared skin storage.
  assert.doesNotMatch(remove.replace(/^\s*;.*$/gm, ''), /RMDir/)
  assert.match(remove, /rmdir \/s \/q "\$APPDATA\\\$\{APP_PACKAGE_NAME\}"/)
  assert.match(remove, /rmdir \/s \/q "\$LOCALAPPDATA\\\$\{APP_PACKAGE_NAME\}-updater"/)
  assert.doesNotMatch(builder, /deleteAppDataOnUninstall/)
})
