/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  PLAY_BOTS_TAB,
  botTabMode,
  canRequestBotMatch,
  placeLeftOfCustom,
  playBotsPlacement,
  searchAsksForBots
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
  const action = { value: PLAY_BOTS_TAB }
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
  const hook = await source('features/matchmaking/use-play-bots-tab.ts')
  assert.match(hook, /playBotsPlacement\(state\.branding\) === 'tabs'/)
  const page = await source('features/matchmaking/PlayPage.tsx')
  assert.match(
    page,
    /placeLeftOfCustom<TabListItem<string>>\(sortedPlayTabs, \{ value: PLAY_BOTS_TAB,/
  )
})

test('an action in the tab row is never selected and cannot be dragged', async () => {
  const tabs = await source('components/ui/TabList.tsx')
  assert.match(tabs, /const selected = !item\.action && value === item\.value/)
  assert.match(tabs, /draggable=\{onReorder && !item\.action \? true : undefined\}/)
})

test('the tab searches in the selected mode when it has bot matches, otherwise the first that does', () => {
  assert.equal(botTabMode('3v3', ['5v5', '3v3', 'cs13_3v3']), '3v3')
  assert.equal(botTabMode('cs13_3v3', ['5v5', 'cs13_3v3']), 'cs13_3v3')
  assert.equal(botTabMode('ffa', ['5v5', 'cs13_3v3']), '5v5')
  assert.equal(botTabMode('arena', ['cs13_3v3']), 'cs13_3v3')
  assert.equal(botTabMode('5v5', []), null)
})

test('opening the Play with Bots tab starts nothing; Find a Game does', async () => {
  const page = await source('features/matchmaking/PlayPage.tsx')
  // It is a real tab: selected like the others, with the map pool below it.
  assert.match(page, /: botsTabOpen \? PLAY_BOTS_TAB :/)
  assert.doesNotMatch(page, /action: true/)
  // Opening it picks a mode with bot matches and nothing else: no search, no request.
  const open = page.slice(
    page.indexOf('if (view === PLAY_BOTS_TAB) {'),
    page.indexOf('if (!isSearching) { botsTab.close()')
  )
  assert.match(open, /if \(isSearching\) return/)
  assert.match(open, /botTabMode\(selectedMode, botModes\)/)
  assert.match(open, /botsTab\.open\(\) return \}/)
  assert.doesNotMatch(open, /handleFindMatch|beginQueue|joinQueue|playWithBots|armSearch/)
  // Leaving for another matchmaking tab closes it, so that search is an ordinary one.
  assert.match(page, /if \(!isSearching\) \{ botsTab\.close\(\)/)
  // Only the search Find a Game starts on the tab asks for bots, with the picked maps.
  assert.equal(page.split('botsTab.armSearch()').length, 2)
  assert.match(page, /if \(botsTab\.active\) botsTab\.armSearch\(\)/)
  const hook = await source('features/matchmaking/use-play-bots-tab.ts')
  assert.match(hook, /open: \(\) => setBotsTab\(true\)/)
  assert.match(
    hook,
    /if \(queueStatus === 'queued' && Date\.now\(\) <= afterSearchUntil\) void playWithBots\(\)/
  )
  assert.equal(hook.split('playWithBots()').length, 2)
  assert.match(hook, /close: \(\) => \{ setBotsTab\(false\) setAfterSearch\(null\) \}/)
})

test('Play with Bots has no Match Found of its own', async () => {
  const page = await source('features/matchmaking/PlayPage.tsx')
  assert.doesNotMatch(page, /BotMatchReadyCheck|botReady/)
  await assert.rejects(
    readFile(
      new URL('../src/renderer/src/features/matchmaking/BotMatchReadyCheck.tsx', import.meta.url)
    )
  )
  const strings = await source('features/i18n/match-notification-translations.ts')
  assert.doesNotMatch(strings, /activity\.botReady\./)
})

test('a search started on the Play with Bots tab tells the backend it wants bots', async () => {
  assert.equal(searchAsksForBots(null, 1_000), false)
  assert.equal(searchAsksForBots(2_000, 1_000), true)
  // A search that starts after the wait ran out is an ordinary one.
  assert.equal(searchAsksForBots(2_000, 2_001), false)
  const store = await source('features/matchmaking/matchmaking.store.ts')
  assert.match(store, /eligibleRegions, .*searchAsksForBots\(get\(\)\.botMatchAfterSearchUntil\) \)/)
  for (const path of ['../src/main/matchmaking.ts', '../src/web/browser-matchmaking.ts']) {
    const text = await readFile(new URL(path, import.meta.url), 'utf8')
    assert.match(text, /withBots === true \? \{ withBots: true \} : \{\}/)
  }
})
