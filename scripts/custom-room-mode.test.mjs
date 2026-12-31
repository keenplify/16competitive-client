/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import * as customGames from '../src/shared/custom-games.ts'
import * as currency from '../src/shared/community-currency.ts'

import * as roomModeHelpers from '../src/renderer/src/features/matchmaking/winter-ffa-label.ts'

import * as roomNames from '../src/renderer/src/features/matchmaking/room-default-name.ts'

const modes = ['unrated', 'cs13_3v3', 'ffa', 'arena']
const noop = () => undefined
const maps = [
  { id: 'de_mirage', displayName: 'Mirage', customModes: ['unrated'] },
  { id: 'fy_iceworld2k', displayName: 'Iceworld', customModes: ['arena'] },
  { id: 'fy_ankara', displayName: 'Ankara', customModes: ['arena'] }
]

async function componentSource(component) {
  return ts.transpileModule(
    await readFile(
      new URL(`../src/renderer/src/features/matchmaking/${component}.tsx`, import.meta.url),
      'utf8'
    ),
    {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ES2022,
        jsx: ts.JsxEmit.ReactJSX
      }
    }
  ).outputText
}

async function formHarness(
  component,
  selectedMode = 'arena',
  roomMode = 'unrated',
  hideDesktop = false,
  game = null,
  remembered = {},
  { roomOverrides = {}, betting = null } = {}
) {
  const [source, editorSource, betPickerSource] = await Promise.all([
    componentSource(component),
    componentSource('RoomEditorDialog'),
    componentSource('RoomBetPicker')
  ])
  const state = { selectedMode, mapsStatus: 'ready', customModes: [...modes] }
  const submitted = []
  const room = {
    id: 'room',
    name: 'Existing room',
    mode: roomMode,
    mapId: 'de_mirage',
    ...roomOverrides
  }
  const roomState = {
    betting,
    closeCreateModal: noop,
    closeRoomSettings: noop,
    savingSettings: false,
    error: null,
    createRoom: async (settings) => {
      submitted.push(settings)
      return false
    },
    updateRoom: async (settings) => {
      submitted.push(settings)
      return true
    }
  }
  let cursor = 0
  const slots = []
  const useState = (initial) => {
    const index = cursor++
    if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial
    return [
      slots[index],
      (value) => {
        slots[index] = value
      }
    ]
  }
  const matchmaking = (select) => select(state)
  matchmaking.getState = () => state
  const context = vm.createContext({ console })
  const editor = new vm.SourceTextModule(editorSource, { context })
  const betPicker = new vm.SourceTextModule(betPickerSource, { context })
  // Create Room and Room settings show modes and maps in panels; these stand-ins expose
  // the choices as selects.
  const select = (value, choices, disabledChoices, onPick) => ({
    type: 'select',
    props: {
      value,
      onChange: (event) => onPick(event.target.value),
      children: choices.map(({ id, name }) => ({
        type: 'option',
        props: { value: id, disabled: disabledChoices.includes(id), children: name }
      }))
    }
  })
  const panels = {
    CustomGameModeList: (props) =>
      select(
        props.mode,
        props.choices.map((id) => ({ id, name: roomModeHelpers.customModeLabel(id) })),
        props.disabledChoices,
        props.onChange
      ),
    RoomMapPicker: (props) =>
      select(
        props.selectedMapId,
        props.maps.map((map) => ({ id: map.id, name: map.displayName })),
        [],
        props.onSelect
      )
  }
  const jsx = (type, props) =>
    panels[type]?.(props) ??
    (type === editor.namespace.RoomEditorDialog || type === betPicker.namespace.RoomBetPicker
      ? type(props)
      : { type, props })
  const module = new vm.SourceTextModule(source, { context })
  await module.link((specifier) => {
    if (specifier === './RoomEditorDialog') return editor
    if (specifier === './RoomBetPicker') return betPicker
    const exports =
      specifier === './custom-room-top-up'
        ? { customRoomErrorOffersTopUp: () => false }
        : specifier === './room-freeze-time-preference'
        ? {
            savedFreezeTime: () => null,
            savedRoomSettings: () => remembered,
            rememberFreezeTime: () => {},
            rememberRoomSettings: () => {}
          }
        : specifier === './room-default-name'
        ? roomNames
        : specifier === './map-previews'
        ? { localMapPreviews: {} }
        : specifier === '../auth/auth.store'
        ? { useAuthStore: (select) => select({ session: null }) }
        : specifier === '../../web-runtime'
        ? { isWebRuntime: () => false, isMobileWeb: () => false }
        : specifier === './WebHelperSetup'
          ? { WebHelperSetup: () => null }
          : specifier === './web-helper-prompt.store'
            ? { useWebHelperPromptStore: (select) => select({ nativeReady: false }) }
            : specifier.includes('partner-game-preference.store')
              ? { usePartnerGamePreferenceStore: (select) => select({ game }) }
              : specifier.includes('shared/game-version')
                ? { gameForMode: (mode) => (mode.startsWith('cs13_') ? 'cs13' : 'cs16') }
                : specifier === 'react/jsx-runtime'
                  ? { jsx, jsxs: jsx, Fragment: 'fragment' }
                  : specifier === 'react'
                    ? { useState, useRef: () => ({ current: null }), useId: () => 'mode' }
                    : specifier.includes('custom-games.store')
                      ? { useCustomGamesStore: (select) => select(roomState) }
                      : specifier.includes('matchmaking.store')
                        ? { useMatchmakingStore: matchmaking }
                        : specifier.includes('shared/custom-games')
                          ? {
                              ...customGames,
                              CUSTOM_GAME_MODES: modes,
                              isCustomGameMode: (value) => modes.includes(value)
                            }
                          : specifier.includes('i18n')
                            ? { useTranslation: () => ({ t: (key) => key }) }
                            : specifier.includes('community/links')
                              ? { useHideDesktopOnlyFeatures: () => hideDesktop }
                              : specifier === 'tailwind-merge'
                                ? { twMerge: (...values) => values.filter(Boolean).join(' ') }
                                : Object.fromEntries(
                                    [...`${source}\n${editorSource}`.matchAll(/import \{([^}]+)\} from/g)]
                                      .flatMap((match) => match[1].split(','))
                                      .map((name) => name.trim().split(' as ')[0])
                                      .filter(Boolean)
                                      .map((name) => [name, name])
                                  )
    const dependencies = specifier.endsWith('/partner-branding.store')
      ? { usePartnerBrandingStore: (select) => select({ vip: null }) }
      : specifier.endsWith('/community-currency')
        ? currency
        : specifier.endsWith('/winter-ffa-label')
          ? roomModeHelpers
          : specifier.endsWith('/custom-mode-name')
            ? { customModeName: (choice, t) => t(roomModeHelpers.customModeLabel(choice)) }
            : specifier.endsWith('/highlight-busy-toast')
              ? { highlightBusyToast: () => false }
              : exports
    return new vm.SyntheticModule(
      Object.keys(dependencies),
      function () {
        for (const [key, value] of Object.entries(dependencies)) this.setExport(key, value)
      },
      { context }
    )
  })
  await module.evaluate()
  const render = (catalog = maps) => {
    cursor = 0
    return module.namespace[component]({ maps: catalog, selectedNodeId: 'node', room })
  }
  return { state, submitted, render }
}

function find(tree, predicate) {
  if (!tree || typeof tree !== 'object') return null
  if (predicate(tree)) return tree
  for (const child of [tree.props?.children].flat(Infinity)) {
    const found = find(child, predicate)
    if (found) return found
  }
  return null
}

test('creating a room after choosing Arena uses Arena and an Arena map', async () => {
  const h = await formHarness('CreateCustomGameModal')
  const tree = h.render()
  assert.equal(find(tree, (node) => node.type === 'select').props.value, 'arena')
  find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
  assert.equal(h.submitted[0].mode, 'arena')
  assert.equal(h.submitted[0].mapId, 'fy_iceworld2k')
})

for (const component of ['CreateCustomGameModal', 'RoomSettingsModal']) {
  test(`${component} never substitutes Ankara for explicitly selected Iceworld`, async () => {
    const h = await formHarness(component, 'unrated')
    let tree = h.render()
    find(tree, (node) => node.type === 'select').props.onChange({ target: { value: 'arena' } })
    tree = h.render()
    const mapSelect = (node) => node.type === 'select' && node.props.value !== 'arena'
    find(tree, mapSelect).props.onChange({ target: { value: 'fy_ankara' } })
    tree = h.render()
    find(tree, mapSelect).props.onChange({ target: { value: 'fy_iceworld2k' } })
    tree = h.render(maps.filter((map) => map.id !== 'fy_iceworld2k'))
    assert.equal(find(tree, mapSelect).props.value, 'fy_iceworld2k')
    find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
    assert.equal(h.submitted.length, 0)
    tree = h.render()
    find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
    assert.equal(h.submitted[0].mode, 'arena')
    assert.equal(h.submitted[0].mapId, 'fy_iceworld2k')
  })
  test(`${component} retains Arena and cannot submit Unranked after a catalog failure`, async () => {
    const h = await formHarness(component, 'unrated')
    let tree = h.render()
    assert.equal(find(tree, (node) => node.type === 'select').props.value, 'unrated')
    find(tree, (node) => node.type === 'select').props.onChange({ target: { value: 'arena' } })
    tree = h.render()
    assert.equal(find(tree, (node) => node.type === 'select').props.value, 'arena')
    h.state.customModes = []
    tree = h.render()
    assert.equal(find(tree, (node) => node.type === 'select').props.value, 'arena')
    find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
    assert.equal(h.submitted.length, 0)
    h.state.customModes = [...modes]
    tree = h.render()
    find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
    assert.equal(h.submitted[0].mode, 'arena')
    assert.equal(h.submitted[0].mapId, 'fy_iceworld2k')
  })
}

test('existing actual CS 1.3 room remains saveable while its catalog is unavailable', async () => {
  const h = await formHarness('RoomSettingsModal', 'cs13_3v3', 'cs13_3v3', true)
  h.state.mapsStatus = 'error'
  h.state.customModes = []
  const tree = h.render([])
  const save = find(tree, (node) => node.props?.type === 'submit')
  assert.equal(save.props.disabled, false)
  find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
  assert.equal(h.submitted[0].mode, 'cs13_3v3')
  assert.equal(h.submitted[0].mapId, 'de_mirage')
  assert.equal(h.submitted[0].classicMode, false)
})

for (const component of ['CreateCustomGameModal', 'RoomSettingsModal']) {
  test(component + ' only offers partner-enabled room modes and FFA variants', async () => {
    const h = await formHarness(component, 'unrated', 'arena')
    h.state.customModes = ['unrated', 'ffa']
    const tree = h.render([...maps, { id: 'cs_office', customModes: ['ffa'] }])
    const offered = (value) =>
      find(tree, (n) => n.type === 'option' && n.props.value === value && !n.props.disabled)
    assert.ok(offered('winter_ffa'))
    assert.ok(offered('unrated'))
    for (const hidden of ['ffa', 'arena', 'cs13_3v3']) assert.equal(offered(hidden), null)
  })
}

for (const component of ['CreateCustomGameModal', 'RoomSettingsModal']) {
  test(component + ' offers Winter FFA from Unranked and submits a winter map', async () => {
    const h = await formHarness(component, 'unrated')
    const catalog = [
      ...maps,
      { id: 'de_dust2', customModes: ['ffa'] },
      { id: 'cs_office', customModes: ['ffa'] }
    ]
    const tree = h.render(catalog)
    assert.ok(
      find(
        tree,
        (n) =>
          n.type === 'option' && n.props.value === 'winter_ffa' && n.props.children === 'warmup.tab'
      )
    )
    assert.ok(find(tree, (n) => n.type === 'option' && n.props.value === 'ffa'))
    find(tree, (n) => n.type === 'select').props.onChange({ target: { value: 'winter_ffa' } })
    const selected = h.render(catalog)
    assert.equal(
      find(selected, (n) => n.type === 'option' && n.props.value === 'de_dust2'),
      null
    )
    find(selected, (n) => n.type === 'form').props.onSubmit({ preventDefault: noop })
    assert.equal(h.submitted[0].mode, 'ffa')
    assert.equal(h.submitted[0].mapId, 'cs_office')
  })
}

for (const component of ['CreateCustomGameModal', 'RoomSettingsModal']) {
  for (const game of ['cs16', 'cs13']) {
    test(component + ' filters room choices for a ' + game + ' handoff', async () => {
      const h = await formHarness(component, 'cs13_3v3', 'unrated', false, game)
      const select = find(h.render(), (node) => node.type === 'select')
      const offered = (value) =>
        Boolean(
          find(
            select,
            (node) => node.type === 'option' && node.props.value === value && !node.props.disabled
          )
        )
      assert.equal(offered('cs13_3v3'), game === 'cs13')
      assert.equal(offered('unrated'), game === 'cs16')
    })
  }
}

for (const component of ['CreateCustomGameModal', 'RoomSettingsModal']) {
  for (const mode of ['cs13_3v3']) {
    test(component + ' sends race to 30 separately from ' + mode, async () => {
      const h = await formHarness(component, mode, mode)
      const catalog = [{ ...maps[0], customModes: [mode] }]
      h.state.customModes = [mode]
      const select = find(h.render(catalog), (node) => node.type === 'select')
      select.props.onChange({ target: { value: mode + '_race30' } })
      const tree = h.render(catalog)
      find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
      assert.equal(h.submitted[0].mode, mode)
      assert.equal(h.submitted[0].halfRounds, 30)
    })
  }
}

test('Classic Mode starts off, is chosen per room and is never sent for CS 1.3', async () => {
  const h = await formHarness('CreateCustomGameModal', 'unrated')
  const panel = (tree) => find(tree, (node) => node.type === 'RoomRuleOptions').props
  const pickMode = (value) =>
    find(h.render(), (node) => node.type === 'select').props.onChange({ target: { value } })
  const catalog = [...maps, { id: 'cs13_de_dust2', customModes: ['cs13_3v3'] }]
  const submit = async (tree) => {
    find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  assert.equal(panel(h.render()).rules.classicMode, false)
  panel(h.render()).onChange({ classicMode: true })
  assert.equal(panel(h.render()).rules.classicMode, true)
  pickMode('cs13_3v3')
  await submit(h.render(catalog))
  assert.equal(h.submitted[0].mode, 'cs13_3v3')
  assert.equal('classicMode' in h.submitted[0], false)
  pickMode('unrated')
  await submit(h.render(catalog))
  assert.equal(h.submitted[1].classicMode, true)

  const next = await formHarness('CreateCustomGameModal', 'unrated')
  find(next.render(), (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
  assert.equal('classicMode' in next.submitted[0], false)
})

test('Room settings saves exact rule values, defaults for blanks, and rejects bad ones', async () => {
  const h = await formHarness('RoomSettingsModal', 'unrated', 'unrated', false, null, {}, {
    roomOverrides: { startingMoney: 1234, roundTimeMinutes: 1.33 }
  })
  const change = (value) =>
    find(h.render(), (node) => node.type === 'RoomRuleOptions').props.onChange(value)
  const save = () => {
    find(h.render(), (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
    return h.submitted.at(-1)
  }
  let saved = save()
  assert.equal(saved.startingMoney, 1234)
  assert.equal(saved.roundTimeMinutes, 1.33)
  assert.equal(saved.freezeTimeSeconds, null)
  assert.equal(saved.technicalTimeouts, true)
  change({ startingMoney: null })
  change({ roundTimeMinutes: null })
  change({ freezeTimeSeconds: 0 })
  saved = save()
  assert.equal(saved.startingMoney, 800)
  assert.equal(saved.roundTimeMinutes, null)
  assert.equal(saved.freezeTimeSeconds, 0)
  for (const bad of [{ startingMoney: 799 }, { startingMoney: null, roundTimeMinutes: 61 }]) {
    const before = h.submitted.length
    change(bad)
    save()
    assert.equal(h.submitted.length, before)
  }
})

test('Create Room sends the rules the owner picks, and only those the mode has', async () => {
  const h = await formHarness('CreateCustomGameModal', 'unrated', 'unrated', false, null, {
    startingMoney: 1600
  })
  const panel = () => find(h.render(), (node) => node.type === 'RoomRuleOptions').props
  const submit = async () => {
    find(h.render(), (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
    await new Promise((resolve) => setTimeout(resolve, 0))
    return h.submitted.at(-1)
  }
  assert.equal(panel().rules.startingMoney, 1600)
  panel().onChange({ friendlyFire: false })
  panel().onChange({ fadeToBlack: true })
  panel().onChange({ roundTimeMinutes: 1.75 })
  panel().onChange({ freezeTimeSeconds: 0 })
  const team = await submit()
  assert.equal(team.startingMoney, 1600)
  assert.equal(team.friendlyFire, false)
  assert.equal(team.fadeToBlack, true)
  assert.equal(team.roundTimeMinutes, 1.75)
  assert.equal(team.freezeTimeSeconds, 0)
  assert.equal('technicalTimeouts' in team, false)
  find(h.render(), (node) => node.type === 'select').props.onChange({ target: { value: 'arena' } })
  const arena = await submit()
  assert.equal(arena.mode, 'arena')
  for (const rule of ['startingMoney', 'friendlyFire', 'fadeToBlack'])
    assert.equal(rule in arena, false)
})

test('the saved mode wins over the queue only while it is available', async () => {
  for (const [game, saved, expected] of [
    ['cs16', 'unrated', 'unrated'],
    ['cs13', 'unrated', 'cs13_3v3_race30']
  ]) {
    const h = await formHarness('CreateCustomGameModal', 'arena', 'unrated', false, game, {
      mode: saved
    })
    assert.equal(find(h.render(), (node) => node.type === 'select').props.value, expected)
  }
})

test('CS 1.3 defaults to Race to 30 and respects a saved MR15 choice', async () => {
  for (const saved of [undefined, 'cs13_3v3']) {
    const h = await formHarness('CreateCustomGameModal', 'cs13_3v3', 'unrated', false, 'cs13', {
      mode: saved
    })
    const tree = h.render([{ ...maps[0], customModes: ['cs13_3v3'] }])
    assert.equal(find(tree, (node) => node.type === 'select').props.value, saved ?? 'cs13_3v3_race30')
    find(tree, (node) => node.type === 'form').props.onSubmit({ preventDefault: noop })
    assert.equal(h.submitted[0].mode, 'cs13_3v3')
    assert.equal(h.submitted[0].halfRounds, saved ? 15 : 30)
  }
})

test('a plain room shows its own community room name, else the queue name', async () => {
  const matchmaking = await import('../src/shared/matchmaking.ts')
  const source = ts.transpileModule(
    await readFile(
      new URL('../src/renderer/src/features/matchmaking/custom-mode-name.ts', import.meta.url),
      'utf8'
    ),
    { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }
  ).outputText
  const context = vm.createContext({})
  const dependencies = {
    '../../../../shared/matchmaking': matchmaking,
    './winter-ffa-label': roomModeHelpers
  }
  const module = new vm.SourceTextModule(source, { context })
  await module.link(
    (name) =>
      new vm.SyntheticModule(
        Object.keys(dependencies[name]),
        function () {
          for (const [key, value] of Object.entries(dependencies[name])) this.setExport(key, value)
        },
        { context }
      )
  )
  await module.evaluate()
  const { customModeName } = module.namespace
  const t = (key, params) =>
    key === 'modeExplainer.raceTag' ? `Race to ${params.target}` : key.split('.').at(-1)
  const choices = ['cs13_3v3', 'cs13_3v3_race30']
  try {
    matchmaking.setCommunityModeNames({ cs13_3v3: 'PUB' })
    assert.equal(customModeName('cs13_3v3', t, choices), 'PUB')
    matchmaking.setCommunityModeNames({ cs13_3v3: 'PUB', cs13_3v3_room: 'Race to 13' })
    assert.equal(customModeName('cs13_3v3', t, choices), 'Race to 13')
    assert.equal(customModeName('cs13_3v3_race30', t, choices), 'cs13_3v3 · Race to 30')
    matchmaking.setCommunityModeNames({ cs13_3v3_room: 'Scrim', cs13_3v3_race30: 'Scrim' })
    assert.equal(customModeName('cs13_3v3', t, choices), 'Scrim · cs13_3v3')
    // Where race to 5 is the community's no-bet format, only its name says so.
    assert.equal(customModeName('cs13_3v3_race5', t, choices), 'cs13_3v3 · Race to 5')
    assert.equal(
      customModeName('cs13_3v3_race5', t, choices, true),
      'cs13_3v3 · Race to 5 (betNoBet)'
    )
    assert.equal(customModeName('cs13_3v3_race30', t, [], true), 'Scrim')
    matchmaking.setCommunityModeNames({})
    assert.equal(customModeName('cs13_3v3_race30', t, [], true), 'cs13_3v3 · Race to 30')
    assert.equal(customModeName('cs13_3v3', t, [], true), 'cs13_3v3 · MR12')
  } finally {
    matchmaking.setCommunityModeNames({})
  }
})

test('room settings keep race to 5 and a bet apart where it is the no-bet format', async () => {
  const legacyMaps = [{ id: 'cs13_de_dust2', displayName: 'Dust II', customModes: ['cs13_3v3'] }]
  const betting = {
    presets: [{ localMinor: 10_000 }],
    custom: { enabled: false },
    currency: { symbol: 'P', localPerPcashMicros: 1_000_000 }
  }
  const harness = (noBetRaceToFive) =>
    formHarness(
      'RoomSettingsModal',
      'cs13_3v3',
      'cs13_3v3',
      false,
      'cs13',
      {},
      {
        betting,
        roomOverrides: {
          mapId: 'cs13_de_dust2',
          halfRounds: 30,
          roundFormat: 'race30',
          betTeamStakeLocalMinor: 10_000,
          noBetRaceToFive
        }
      }
    )
  const modeSelect = (node) =>
    node.type === 'select' && String(node.props.value).startsWith('cs13_')
  const betButton = (noBet) => (node) =>
    node.type === 'button' &&
    node.props['aria-pressed'] !== undefined &&
    (node.props.children === 'customRoom.betNoBet') === noBet
  const save = (h) => {
    find(h.render(legacyMaps), (node) => node.type === 'form').props.onSubmit({
      preventDefault: noop
    })
    return h.submitted.at(-1)
  }

  const h = await harness(true)
  assert.equal(find(h.render(legacyMaps), modeSelect).props.value, 'cs13_3v3_race30')
  // Choosing race to 5 drops the bet.
  find(h.render(legacyMaps), modeSelect).props.onChange({ target: { value: 'cs13_3v3_race5' } })
  assert.equal(find(h.render(legacyMaps), modeSelect).props.value, 'cs13_3v3_race5')
  assert.equal(find(h.render(legacyMaps), betButton(true)).props['aria-pressed'], true)
  let saved = save(h)
  assert.equal(saved.halfRounds, 5)
  assert.equal(saved.betTeamStakeLocalMinor, null)
  // Without a bet another format can be picked, but it waits for a bet and does not save.
  find(h.render(legacyMaps), modeSelect).props.onChange({ target: { value: 'cs13_3v3_race30' } })
  assert.equal(find(h.render(legacyMaps), modeSelect).props.value, 'cs13_3v3_race30')
  const before = h.submitted.length
  save(h)
  assert.equal(h.submitted.length, before)
  // "No bet" is not offered for a format that needs a bet; race to 5 is the way back.
  assert.equal(find(h.render(legacyMaps), betButton(true)).props.disabled, true)
  find(h.render(legacyMaps), modeSelect).props.onChange({ target: { value: 'cs13_3v3_race5' } })
  assert.equal(find(h.render(legacyMaps), betButton(true)).props.disabled, false)
  find(h.render(legacyMaps), modeSelect).props.onChange({ target: { value: 'cs13_3v3_race30' } })
  // Adding a bet moves the room off race to 5.
  find(h.render(legacyMaps), betButton(false)).props.onClick()
  assert.equal(find(h.render(legacyMaps), modeSelect).props.value, 'cs13_3v3_race30')
  saved = save(h)
  assert.equal(saved.halfRounds, 30)
  assert.equal(saved.betTeamStakeLocalMinor, 10_000)
  // With a bet MR12 is available again.
  find(h.render(legacyMaps), modeSelect).props.onChange({ target: { value: 'cs13_3v3' } })
  saved = save(h)
  assert.equal(saved.halfRounds, 15)
  assert.equal(saved.betTeamStakeLocalMinor, 10_000)

  // With a bet on the room, "No bet" stays away until race to 5 is picked.
  assert.equal(find(h.render(legacyMaps), betButton(true)).props.disabled, true)

  // Other communities keep a bet on race to 5.
  const open = await harness(false)
  find(open.render(legacyMaps), modeSelect).props.onChange({
    target: { value: 'cs13_3v3_race5' }
  })
  saved = save(open)
  assert.equal(saved.halfRounds, 5)
  assert.equal(saved.betTeamStakeLocalMinor, 10_000)
})

test('Create Room offers bets, and a format that needs a bet waits for one', async () => {
  const legacyMaps = [{ id: 'cs13_de_dust2', displayName: 'Dust II', customModes: ['cs13_3v3'] }]
  const betting = {
    presets: [{ localMinor: 10_000 }],
    custom: { enabled: false },
    currency: { symbol: 'P', localPerPcashMicros: 1_000_000 }
  }
  const modeSelect = (node) =>
    node.type === 'select' && String(node.props.value).startsWith('cs13_')
  const betButton = (noBet) => (node) =>
    node.type === 'button' &&
    node.props['aria-pressed'] !== undefined &&
    (node.props.children === 'customRoom.betNoBet') === noBet
  const submit = (h) => {
    find(h.render(legacyMaps), (node) => node.type === 'form').props.onSubmit({
      preventDefault: noop
    })
    return h.submitted.at(-1)
  }

  // Without betting in the community there are no bet choices.
  const plain = await formHarness('CreateCustomGameModal', 'cs13_3v3', 'cs13_3v3', false, 'cs13')
  assert.equal(find(plain.render(legacyMaps), betButton(true)), null)

  const h = await formHarness('CreateCustomGameModal', 'cs13_3v3', 'cs13_3v3', false, 'cs13', {}, {
    betting
  })
  const select = find(h.render(legacyMaps), modeSelect)
  assert.ok(select, 'Create Room should show the Legacy 1.3 formats')
  // No bet is picked first, and a room made that way carries none.
  assert.equal(find(h.render(legacyMaps), betButton(true)).props['aria-pressed'], true)
  assert.equal('betTeamStakeLocalMinor' in submit(h), false)
  // The first create settles before the form takes another.
  await new Promise((resolve) => setTimeout(resolve, 0))
  find(h.render(legacyMaps), betButton(false)).props.onClick()
  assert.equal(submit(h).betTeamStakeLocalMinor, 10_000)
})
