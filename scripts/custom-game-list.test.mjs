import { readFileSync } from 'node:fs'
import ts from 'typescript'
/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import * as roomNames from '../src/renderer/src/features/matchmaking/room-default-name.ts'
import { test } from 'node:test'
import { loadCustomGameList, registeredRoomOrigin } from '../src/shared/custom-game-list.ts'
import * as winterModes from '../src/renderer/src/features/matchmaking/winter-ffa-label.ts'

const node = (id, latencyMs, available = true) => ({ id, latencyMs, available })

test('occupied room host accepts its own origin and rejects unregistered origins', () => {
  const publicApiUrl = 'https://ph.example:2280'
  const nodes = [{ publicApiUrl, available: false }]
  assert.equal(registeredRoomOrigin(nodes, publicApiUrl), publicApiUrl)
  assert.throws(() => registeredRoomOrigin(nodes, 'https://ph.example'))
  assert.throws(() => registeredRoomOrigin([], publicApiUrl))
})

test('rooms from every server are listed, selected server first and the rest by ping', async () => {
  const calls = []
  const room = (id, hostNodeId) => ({ id, hostNodeId })
  const result = await loadCustomGameList(
    [node('far', 240), node('unknown', null), node('selected', 120), node('nearest', 30)],
    'selected',
    async ({ id }) => {
      calls.push(id)
      return { rooms: [room(`${id}-1`, id), room(`${id}-2`, id)], betting: null }
    }
  )
  assert.deepEqual(calls.sort(), ['far', 'nearest', 'selected', 'unknown'])
  assert.deepEqual(
    result.rooms.map(({ id }) => id),
    ['selected-1', 'selected-2', 'nearest-1', 'nearest-2', 'far-1', 'far-2', 'unknown-1', 'unknown-2']
  )
})

test('a retired or offline selected server still lists the other servers by ping', async () => {
  const room = (id, hostNodeId) => ({ id, hostNodeId })
  for (const selection of ['retired-node-id', 'saved']) {
    const result = await loadCustomGameList(
      [node('far', 240), node('saved', 50), node('nearest', 30)],
      selection,
      async ({ id }) => {
        if (id === 'saved') throw new Error('offline')
        return { rooms: [room(id, id)], betting: null }
      }
    )
    assert.deepEqual(
      result.rooms.map(({ id }) => id),
      ['nearest', 'far']
    )
  }
})

test('match capacity does not prevent browsing existing rooms', async () => {
  const calls = []
  await loadCustomGameList([node('full', 30, false)], 'full', async ({ id }) => {
    calls.push(id)
    return { rooms: [], betting: null }
  })
  assert.deepEqual(calls, ['full'])
})

test('all-server browsing deduplicates rooms and tolerates partial outages', async () => {
  const room = { id: 'room' }
  assert.deepEqual(
    await loadCustomGameList(
      [node('one', 10), node('two', 20), node('offline', null)],
      null,
      async ({ id }) => {
        if (id === 'offline') throw new Error('offline')
        return { rooms: [room], betting: null }
      }
    ),
    { rooms: [room], betting: null }
  )
})

test('an empty registry or total outage remains an error rather than an empty success', async () => {
  await assert.rejects(
    loadCustomGameList([], 'retired', async () => []),
    /customGames.listUnavailable/
  )
  for (const selection of [null, 'saved']) {
    await assert.rejects(
      loadCustomGameList([node('saved', null)], selection, async () => {
        throw new Error('offline')
      }),
      /customGames.listUnavailable/
    )
  }
})

test('partner web custom creation includes backend-enabled CS13 and excludes disabled modes', () => {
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
  for (const enabled of [['unrated', 'ffa', 'cs13_3v3'], ['unrated']]) {
    const jsx = (type, props) => ({ type, props })
    const dependencies = {
      './winter-ffa-label': winterModes,
      './room-default-name': roomNames,
      './RoomEditorDialog': { RoomEditorDialog: 'room-editor' },
      '../partner-branding/partner-branding.store': {
        usePartnerBrandingStore: (select) => select({ vip: null })
      },
      '../settings/partner-game-preference.store': {
        usePartnerGamePreferenceStore: (select) => select({ game: null })
      },
      '../../../../shared/game-version': {
        gameForMode: (mode) => (mode.startsWith('cs13_') ? 'cs13' : 'cs16')
      },
      react: {
        useState: (initial) => [
          typeof initial === 'function' ? initial() : initial,
          () => undefined
        ]
      },
      'react/jsx-runtime': { jsx, jsxs: jsx },
      '../community/links': { useHideDesktopOnlyFeatures: () => true },
      '../i18n/i18n': { useTranslation: () => ({ t: (key) => key }) },
      '../../../../shared/custom-games': {
        CUSTOM_GAME_MODES: ['unrated', 'ffa', 'cs13_3v3'],
        isCustomGameMode: (value) => ['unrated', 'ffa', 'cs13_3v3'].includes(value)
      },
      './matchmaking.store': {
        useMatchmakingStore: Object.assign((select) => select({ customModes: enabled }), {
          getState: () => ({ selectedMode: 'unrated' })
        })
      },
      '../../web-runtime': { isWebRuntime: () => false, isMobileWeb: () => false },
      './web-helper-prompt.store': {
        useWebHelperPromptStore: (select) => select({ nativeReady: false })
      },
      './custom-games.store': { useCustomGamesStore: (select) => select({}) },
      './custom-room-top-up': { customRoomErrorOffersTopUp: () => false },
      './room-freeze-time-preference': {
        savedFreezeTime: () => null,
        savedRoomSettings: () => ({})
      },
      '../auth/auth.store': { useAuthStore: (select) => select({ session: null }) }
    }
    const exports = {}
    new Function('require', 'exports', source)((name) => dependencies[name] ?? {}, exports)
    const tree = exports.CreateCustomGameModal({ maps: [] })
    const options = []
    const walk = (node) => {
      if (Array.isArray(node)) return node.forEach(walk)
      if (!node || typeof node !== 'object') return
      if (node.type === 'room-editor') options.push(...node.props.choices)
      walk(node.props?.children)
    }
    walk(tree)
    assert.deepEqual(
      options,
      enabled.flatMap((mode) =>
        mode === 'cs13_3v3' ? [mode, mode + '_race30', mode + '_race5'] : [mode]
      )
    )
  }
})
