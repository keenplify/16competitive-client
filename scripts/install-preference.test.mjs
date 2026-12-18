import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { preferredGameFromDownloadName } from '../src/shared/install-preference.ts'
import { partnerIdFromDownloadName } from '../src/shared/partner-attribution.ts'
import { useOnboardingStore } from '../src/renderer/src/features/settings/onboarding.store.ts'

const id = '12345678-1234-4123-8123-123456789abc'

test('1.3 downloads are recognized and keep partner attribution', () => {
  for (const name of [
    '16competitive-client--game-cs13.exe',
    '16competitive-client--game-cs13 (1).exe',
    '16competitive-client--game-cs13.AppImage',
    `16competitive-client--game-cs13--partner-${id}.exe`,
    `16competitive-client--game-cs13--partner-${id} (2).AppImage`
  ])
    assert.equal(preferredGameFromDownloadName(name), 'cs13', name)
  assert.equal(partnerIdFromDownloadName(`16competitive-client--game-cs13--partner-${id}.exe`), id)
  assert.equal(
    partnerIdFromDownloadName(`16competitive-client--game-cs13--partner-${id} (2).AppImage`),
    id
  )
  for (const name of [
    '16competitive-client.exe',
    `16competitive-client--partner-${id}.exe`,
    '16competitive-client--game-cs130.exe',
    '1.6 Competitive.exe'
  ])
    assert.equal(preferredGameFromDownloadName(name), null, name)
})

test('the Windows installer writes the preference before partner attribution, from its own name', () => {
  const nsis = readFileSync(new URL('../build/partner-attribution.nsh', import.meta.url), 'utf8')
  const install = nsis.slice(nsis.indexOf('!macro customInstall'))
  assert.match(install, /StrStr\} \$R1 "\$EXEFILE" "--game-cs13"/)
  assert.match(install, /install-preference\.json/)
  assert.ok(install.indexOf('--game-cs13') < install.indexOf('--partner-'))
})

test('onboarding lists 1.3 first only when asked, and never overrides a choice', () => {
  const store = useOnboardingStore
  store.getState().reset()
  assert.equal(store.getState().games, null)

  store.getState().setPriorityGame('cs13')
  assert.equal(store.getState().games, 'cs13')
  assert.equal(store.getState().wantsCs13, true)

  // A reset for another account starts from the same 1.3-first choice.
  store.getState().toggleGame('cs13')
  store.getState().toggleGame('cs16')
  store.getState().reset()
  assert.equal(store.getState().games, 'cs13')

  // Arriving late does not replace what the player already picked.
  store.setState({ priorityGame: null, games: 'cs16', wantsCs13: false })
  store.getState().setPriorityGame('cs13')
  assert.equal(store.getState().games, 'cs16')
  assert.equal(store.getState().priorityGame, 'cs13')

  // Nor does it change the selection after the games step.
  store.setState({ priorityGame: null, games: null, step: 'appearance' })
  store.getState().setPriorityGame('cs13')
  assert.equal(store.getState().games, null)
  store.setState({ step: 'games', priorityGame: null })
})
