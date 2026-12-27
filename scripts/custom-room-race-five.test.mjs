/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'
import {
  isCustomHalfRounds,
  isSelectableHalfRounds,
  roomHalfRoundsOf
} from '../src/shared/custom-games.ts'
import * as winterModes from '../src/renderer/src/features/matchmaking/winter-ffa-label.ts'

const { backendMode, betRuleChoice, needsBet, roomHalfRounds, roomModeChoice } = winterModes

test('race to 5 is a Legacy 1.3 choice that saves as 5', () => {
  assert.equal(backendMode('cs13_3v3_race5'), 'cs13_3v3')
  assert.equal(roomHalfRounds('cs13_3v3_race5'), 5)
  assert.equal(roomModeChoice('cs13_3v3', 'de_dust2', 5), 'cs13_3v3_race5')
  assert.equal(isSelectableHalfRounds(5), true)
  assert.equal(isCustomHalfRounds(5), true)
})

test('the room format comes from roundFormat, with halfRounds for older backends', () => {
  // Backends report a race to 5 room as 15 so released launchers keep listing rooms.
  assert.equal(roomHalfRoundsOf({ halfRounds: 15, roundFormat: 'race5' }), 5)
  assert.equal(roomHalfRoundsOf({ halfRounds: 30, roundFormat: 'race30' }), 30)
  assert.equal(roomHalfRoundsOf({ halfRounds: 15, roundFormat: 'mr12' }), 15)
  assert.equal(roomHalfRoundsOf({ halfRounds: 30 }), 30)
})

test('only communities with the rule need a bet for MR12 and race to 30 in Legacy 1.3', () => {
  for (const choice of ['cs13_3v3', 'cs13_3v3_race30']) {
    assert.equal(needsBet(choice, true), true)
    assert.equal(needsBet(choice, false), false)
  }
  assert.equal(needsBet('cs13_3v3_race5', true), false)
  assert.equal(needsBet('unrated_race30', true), false)
  assert.equal(needsBet('unrated', true), false)
})

test('where race to 5 is the no-bet format, a bet and race to 5 never go together', () => {
  for (const choice of ['cs13_3v3', 'cs13_3v3_race30', 'cs13_3v3_race5'])
    assert.equal(betRuleChoice(choice, true, false), 'cs13_3v3_race5')
  assert.equal(betRuleChoice('cs13_3v3', true, true), 'cs13_3v3')
  assert.equal(betRuleChoice('cs13_3v3_race30', true, true), 'cs13_3v3_race30')
  assert.equal(betRuleChoice('cs13_3v3_race5', true, true), 'cs13_3v3_race30')
  // CS 1.6 rooms and communities without the rule keep the owner's choice.
  for (const hasBet of [true, false]) {
    for (const choice of ['unrated', 'ffa', 'arena', 'winter_ffa'])
      assert.equal(betRuleChoice(choice, true, hasBet), choice)
    for (const choice of ['cs13_3v3', 'cs13_3v3_race30', 'cs13_3v3_race5'])
      assert.equal(betRuleChoice(choice, false, hasBet), choice)
  }
})

function renderCreateModal(noBetCs13RaceToFive) {
  const source = ts.transpileModule(
    readFileSync(
      new URL(
        '../src/renderer/src/features/matchmaking/CreateCustomGameModal.tsx',
        import.meta.url
      ),
      'utf8'
    ),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX
      }
    }
  ).outputText
  const jsx = (type, props) => ({ type, props })
  const modes = ['unrated', 'cs13_3v3']
  const dependencies = {
    './highlight-busy-toast': { highlightBusyToast: () => false },
    './winter-ffa-label': winterModes,
    './CustomGameModePicker': { CustomGameModePicker: 'mode-picker' },
    '../partner-branding/partner-branding.store': {
      usePartnerBrandingStore: (select) => select({ vip: null, branding: { noBetCs13RaceToFive } })
    },
    '../settings/partner-game-preference.store': {
      usePartnerGamePreferenceStore: (select) => select({ game: 'cs13' })
    },
    '../../../../shared/game-version': {
      gameForMode: (mode) => (mode.startsWith('cs13_') ? 'cs13' : 'cs16')
    },
    react: {
      useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => undefined]
    },
    'react/jsx-runtime': { jsx, jsxs: jsx },
    '../i18n/i18n': { useTranslation: () => ({ t: (key) => key }) },
    '../../../../shared/custom-games': {
      CUSTOM_GAME_MODES: modes,
      isCustomGameMode: (value) => modes.includes(value)
    },
    './matchmaking.store': {
      useMatchmakingStore: Object.assign((select) => select({ customModes: modes }), {
        getState: () => ({ selectedMode: 'cs13_3v3' })
      })
    },
    './custom-games.store': { useCustomGamesStore: (select) => select({}) },
    './custom-room-top-up': { customRoomErrorOffersTopUp: () => false },
    './room-freeze-time-preference': {
      savedFreezeTime: () => null,
      // A choice the owner can no longer make without a bet is not restored.
      savedRoomSettings: () => ({ mode: 'cs13_3v3_race30' })
    },
    '../auth/auth.store': { useAuthStore: (select) => select({ session: null }) }
  }
  const exports = {}
  new Function('require', 'exports', source)((name) => dependencies[name] ?? {}, exports)
  const tree = exports.CreateCustomGameModal({ maps: [], selectedNodeId: null })
  const found = { picker: null, rule: null }
  const walk = (node) => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node || typeof node !== 'object') return
    if (node.type === 'mode-picker') found.picker = node.props
    if (node.props?.id === 'create-room-bet-rule') found.rule = node.props
    walk(node.props?.children)
  }
  walk(tree)
  return found
}

test('a community with the rule creates Legacy 1.3 rooms as race to 5 and explains why', () => {
  const { picker, rule } = renderCreateModal(true)
  assert.equal(picker.mode, 'cs13_3v3_race5')
  assert.deepEqual(picker.disabledChoices, ['cs13_3v3', 'cs13_3v3_race30'])
  assert.equal(picker.describedBy, 'create-room-bet-rule')
  assert.equal(picker.raceToFiveIsNoBet, true)
  assert.equal(rule.children, 'customRoom.raceToFiveNeedsBet')
})

test('other communities keep every Legacy 1.3 format without a bet', () => {
  const { picker, rule } = renderCreateModal(false)
  assert.equal(picker.mode, 'cs13_3v3_race30')
  assert.deepEqual(picker.disabledChoices, [])
  assert.equal(picker.raceToFiveIsNoBet, false)
  assert.equal(rule, null)
})

test('a format that needs a bet stays picked, and unsaved, until a bet is chosen', () => {
  const { waitsForBet } = winterModes
  for (const choice of ['cs13_3v3', 'cs13_3v3_race30']) {
    assert.equal(waitsForBet(choice, true, false, true), true)
    // A bet settles it, "No bet" drops the pick, and other communities have no rule.
    assert.equal(waitsForBet(choice, true, true, true), false)
    assert.equal(waitsForBet(choice, true, false, false), false)
    assert.equal(waitsForBet(choice, false, false, true), false)
  }
  assert.equal(waitsForBet('cs13_3v3_race5', true, false, true), false)
  assert.equal(waitsForBet('unrated', true, false, true), false)
})
