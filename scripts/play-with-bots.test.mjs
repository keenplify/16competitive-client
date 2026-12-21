/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  PLAY_BOTS_ACTION,
  canRequestBotMatch,
  placeLeftOfCustom,
  playBotsPlacement
} from '../src/renderer/src/features/matchmaking/play-with-bots.ts'

const source = async (path) =>
  (await readFile(new URL(`../src/renderer/src/${path}`, import.meta.url), 'utf8')).replace(
    /\s+/g,
    ' '
  )

test('the button stays beside the search status unless the community moves or hides it', () => {
  assert.equal(playBotsPlacement(null), 'search')
  assert.equal(playBotsPlacement({}), 'search')
  assert.equal(playBotsPlacement({ playWithBotsEnabled: true }), 'search')
  assert.equal(playBotsPlacement({ playWithBotsBesideCustom: true }), 'tabs')
  assert.equal(
    playBotsPlacement({ playWithBotsEnabled: true, playWithBotsBesideCustom: true }),
    'tabs'
  )
  // Turning Play with Bots off hides it wherever it would have been.
  assert.equal(playBotsPlacement({ playWithBotsEnabled: false }), 'hidden')
  assert.equal(
    playBotsPlacement({ playWithBotsEnabled: false, playWithBotsBesideCustom: true }),
    'hidden'
  )
})

test('the button sits directly left of Custom Game in any tab order', () => {
  const action = { value: PLAY_BOTS_ACTION }
  const values = (tabs) => placeLeftOfCustom(tabs, action).map((tab) => tab.value)
  assert.deepEqual(values([{ value: 'cs13' }, { value: 'custom' }]), [
    'cs13',
    'play_bots',
    'custom'
  ])
  assert.deepEqual(values([{ value: 'custom' }, { value: 'competitive' }]), [
    'play_bots',
    'custom',
    'competitive'
  ])
  assert.deepEqual(values([{ value: 'competitive' }, { value: 'custom' }, { value: 'arena' }]), [
    'competitive',
    'play_bots',
    'custom',
    'arena'
  ])
  assert.deepEqual(values([{ value: 'competitive' }]), ['competitive', 'play_bots'])
})

test('a bot match needs an active search led by this player, wherever the button is', () => {
  const ready = {
    botsEnabled: true,
    queueStatus: 'queued',
    botFillOptIn: false,
    botMatchPending: false,
    warmupBusy: false,
    partyLeaderId: undefined,
    playerId: 'me'
  }
  assert.equal(canRequestBotMatch(ready), true)
  assert.equal(canRequestBotMatch({ ...ready, partyLeaderId: 'me' }), true)
  assert.equal(canRequestBotMatch({ ...ready, partyLeaderId: 'friend' }), false)
  assert.equal(canRequestBotMatch({ ...ready, botsEnabled: false }), false)
  assert.equal(canRequestBotMatch({ ...ready, botFillOptIn: true }), false)
  assert.equal(canRequestBotMatch({ ...ready, botMatchPending: true }), false)
  assert.equal(canRequestBotMatch({ ...ready, warmupBusy: true }), false)
  for (const queueStatus of ['idle', 'joining', 'leaving', 'countdown'])
    assert.equal(canRequestBotMatch({ ...ready, queueStatus }), false)
})

test('the search panel drops its button when the community moves it to the tab row', async () => {
  const panel = await source('features/matchmaking/MatchSearchPanel.tsx')
  assert.match(panel, /playBotsPlacement\(state\.branding\) === 'search'/)
  assert.equal(panel.match(/\{botsEnabled && selectedMode !== 'ffa' && \(/g)?.length, 2)
  const hook = await source('features/matchmaking/use-play-bots-action.ts')
  assert.match(hook, /const shown = placement === 'tabs'/)
  assert.match(hook, /if \(!shown\) return \{ item: null, play \}/)
  assert.match(hook, /useMatchmakingStore\(\(state\) => state\.playWithBots\)/)
  const page = await source('features/matchmaking/PlayPage.tsx')
  assert.match(page, /if \(view === PLAY_BOTS_ACTION\) \{ playBotsAction\.play\(\) return \}/)
  assert.match(
    page,
    /placeLeftOfCustom<TabListItem<string>>\(sortedPlayTabs, playBotsAction\.item\)/
  )
})

test('an action in the tab row is never selected and cannot be dragged', async () => {
  const tabs = await source('components/ui/TabList.tsx')
  assert.match(tabs, /const selected = !item\.action && value === item\.value/)
  assert.match(tabs, /draggable=\{onReorder && !item\.action \? true : undefined\}/)
})
