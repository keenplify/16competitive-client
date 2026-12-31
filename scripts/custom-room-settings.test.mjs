/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'
import { create } from 'zustand'

const source = ts.transpileModule(
  await readFile(
    new URL('../src/renderer/src/features/matchmaking/custom-games.store.ts', import.meta.url),
    'utf8'
  ),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }
).outputText
const room = {
  id: 'room-1',
  ownerId: 'owner',
  name: 'Custom Game',
  mode: 'unrated',
  mapId: 'de_dust2',
  state: 'WAITING',
  hasPassword: false,
  hostApiUrl: 'http://localhost:3000',
  members: []
}
const deferred = () => {
  let resolve, reject
  const promise = new Promise((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}
async function harness(overrides = {}, region = { selectedNodeId: 'local' }) {
  let persisted = { ...room },
    starts = 0
  const api = {
    list: async () => ({ rooms: [persisted], betting: null }),
    mine: async () => persisted,
    update: async (_id, settings) => {
      persisted = { ...persisted, ...settings }
      return persisted
    },
    start: async () => {
      starts++
      return { ...persisted, state: 'READY_CHECK' }
    },
    ...overrides
  }
  const context = vm.createContext({ console, Error, window: { api: { customGames: api } } })
  const module = new vm.SourceTextModule(source, { context })
  const mocks = {
    '../../web-runtime': { isWebRuntime: () => false, isMobileWeb: () => false },
    './native-helper-action': { verifyInstalledNativeHelper: async () => false },
    '../skins/asset-download-gate': { waitForGameFiles: overrides.checkFiles ?? (async () => true) },
    './web-helper-required.store': {
      ensureRequiredWebHelper: async () => true,
      demandWebHelper: () => undefined,
      isWebHelperRequiredError: () => false
    },
    './web-helper-prompt.store': { useWebHelperPromptStore: { setState: () => undefined } },
    zustand: { create },
    './matchmaking-preferences': { saveMatchmakingPreferences: async () => {} },
    '../auth/auth.store': { useAuthStore: { getState: () => ({ player: null }) } },
    'react-toastify': { toast: { loading: () => 'save', update: () => {} } },
    '../i18n/i18n': {
      translate: (_language, key) => 'translated:' + key,
      useLanguageStore: { getState: () => ({ language: 'en' }) }
    },
    './friendly-fire-message': { friendlyFireMessage: (value) => value },
    './custom-room-top-up': { topUpRequiredText: () => null },
    './matchmaking.store': {
      useMatchmakingStore: {
        getState: () => ({
          selectedNodeId: region.selectedNodeId,
          nodes: [
            { id: 'local', publicApiUrl: room.hostApiUrl },
            { id: 'ph', publicApiUrl: 'https://ph.example' }
          ],
          match: null
        })
      }
    },
    '../party/party.store': { usePartyStore: { getState: () => ({ refresh: async () => {} }) } }
  }
  await module.link(
    (specifier) =>
      new vm.SyntheticModule(
        Object.keys(mocks[specifier]),
        function () {
          for (const [name, value] of Object.entries(mocks[specifier])) this.setExport(name, value)
        },
        { context }
      )
  )
  await module.evaluate()
  const store = module.namespace.useCustomGamesStore
  store.setState({ currentRoom: { ...room }, rooms: [{ ...room }] })
  return { store, state: () => store.getState(), starts: () => starts }
}

test('saved mode is authoritative before ready check; polling cannot overwrite it', async () => {
  const pending = deferred(),
    poll = deferred()
  const h = await harness({ update: () => pending.promise, mine: () => poll.promise })
  h.state().openRoomSettings()
  await h.state().startRoom()
  assert.equal(h.starts(), 0)
  const saving = h.state().updateRoom({ mode: 'cs13_3v3', mapId: 'de_dust2' })
  assert.equal(h.state().savingSettings, true)
  await h.state().startRoom()
  assert.equal(h.starts(), 0)
  const refresh = h.state().refresh()
  const saved = { ...room, mode: 'cs13_3v3' }
  pending.resolve(saved)
  assert.equal(await saving, true)
  poll.resolve({ ...room })
  await refresh
  assert.equal(h.state().currentRoom.mode, 'cs13_3v3')
  assert.equal(h.state().settingsModalOpen, false)
  assert.equal(h.state().savingSettings, false)
})

test('switching mode then saving starts the newly persisted mode', async () => {
  const h = await harness()
  h.state().openRoomSettings()
  assert.equal(
    await h
      .state()
      .updateRoom({ name: 'Classic room', mode: 'unrated', classicMode: true, mapId: 'de_inferno' }),
    true
  )
  await h.state().startRoom()
  assert.equal(h.starts(), 1)
  assert.equal(h.state().currentRoom.mode, 'unrated')
  assert.equal(h.state().currentRoom.classicMode, true)
  assert.equal(h.state().currentRoom.mapId, 'de_inferno')
  assert.equal(h.state().currentRoom.state, 'READY_CHECK')
})

test('starting money is persisted with room settings before ready check', async () => {
  const h = await harness()
  assert.equal(await h.state().updateRoom({ startingMoney: 16000 }), true)
  assert.equal(h.state().currentRoom.startingMoney, 16000)
  await h.state().startRoom()
  assert.equal(h.starts(), 1)
  assert.equal(h.state().currentRoom.startingMoney, 16000)
})

test('failed save keeps the popup open and leaves the confirmed mode unchanged', async () => {
  const h = await harness({
    update: async () => {
      throw new Error('offline')
    }
  })
  h.state().openRoomSettings()
  assert.equal(await h.state().updateRoom({ mode: 'ffa' }), false)
  assert.equal(h.state().settingsModalOpen, true)
  assert.equal(h.state().currentRoom.mode, 'unrated')
  assert.equal(h.state().savingSettings, false)
  assert.ok(h.state().error)
  await h.state().refresh()
  assert.ok(h.state().error, 'polling must preserve the visible save failure')
  await h.state().startRoom()
  assert.equal(h.starts(), 0)
  h.state().closeRoomSettings()
  assert.equal(h.state().settingsModalOpen, false)
})

test('late save cannot replace another room after leaving', async () => {
  const pending = deferred()
  const h = await harness({ update: () => pending.promise })
  const saving = h.state().updateRoom({ mode: 'ffa' })
  h.store.setState({ currentRoom: { ...room, id: 'another-room' } })
  pending.resolve({ ...room, mode: 'ffa' })
  assert.equal(await saving, false)
  assert.equal(h.state().currentRoom.id, 'another-room')
})

test('friendly fire off is persisted before ready check', async () => {
  const h = await harness()
  assert.equal(await h.state().updateRoom({ friendlyFire: false }), true)
  assert.equal(h.state().currentRoom.friendlyFire, false)
  await h.state().startRoom()
  assert.equal(h.state().currentRoom.friendlyFire, false)
})

test('installation rejection is translated and does not enter the room', async () => {
  const h = await harness({
    join: async () => {
      throw new Error('legacy.error.installationRequired')
    }
  })
  h.store.setState({ currentRoom: null })
  h.store.setState({ rooms: [{ ...room, id: 'legacy-room', mode: 'cs13_3v3' }] })
  assert.equal(await h.state().joinRoom('legacy-room'), false)
  assert.equal(h.state().currentRoom, null)
  assert.equal(h.state().error, 'translated:legacy.error.installationRequired')
})

test('list failure preserves a successful room restore and shows translated feedback', async () => {
  const restored = { ...room, id: 'restored-room' }
  const h = await harness({
    list: async () => {
      throw new Error("Error invoking remote method 'custom-games:list': offline")
    },
    mine: async () => restored
  })
  await h.state().refresh()
  assert.equal(h.state().currentRoom.id, 'restored-room')
  assert.equal(h.state().rooms[0].id, room.id)
  assert.equal(h.state().status, 'error')
  assert.equal(h.state().error, 'translated:customGames.refreshUnavailable')
})

test('room restore failure retains membership while updating the browser list', async () => {
  const h = await harness({
    list: async () => ({ rooms: [{ ...room, name: 'Updated room' }], betting: null }),
    mine: async () => {
      throw new Error('offline')
    }
  })
  await h.state().refresh()
  assert.equal(h.state().currentRoom.name, room.name)
  assert.equal(h.state().rooms[0].name, 'Updated room')
  assert.equal(h.state().error, 'translated:customGames.refreshUnavailable')
})

test('polling does not overlap and successful recovery clears the refresh error', async () => {
  const pending = deferred()
  let requests = 0
  const h = await harness({
    list: () => {
      requests++
      return pending.promise
    }
  })
  h.store.setState({ error: 'previous refresh failure' })
  const refresh = h.state().refresh()
  await h.state().refresh()
  assert.equal(requests, 1)
  pending.resolve({ rooms: [], betting: null })
  await refresh
  assert.equal(h.state().status, 'ready')
  assert.equal(h.state().error, null)
})

test('slow room chat polls share one in-flight request and retry after failure', async () => {
  const pending = deferred()
  let calls = 0
  const h = await harness({
    getChatHistory: () => {
      calls++
      return pending.promise
    }
  })
  const first = h.state().refreshChat()
  await Promise.all([h.state().refreshChat(), h.state().refreshChat()])
  assert.equal(calls, 1)
  pending.reject(new Error('timeout'))
  await first
  assert.equal(h.state().chatRequest, null)
  assert.equal(h.state().chatError, 'load')
  await h.state().refreshChat()
  assert.equal(calls, 2)
})

test('a stale room chat request cannot overwrite a moved room or clear its pending read', async () => {
  const old = deferred(),
    next = deferred()
  const h = await harness({
    getChatHistory: (_id, host) => (host === room.hostApiUrl ? old.promise : next.promise)
  })
  const first = h.state().refreshChat()
  h.store.setState({ currentRoom: { ...room, hostApiUrl: 'https://other.example' } })
  const second = h.state().refreshChat()
  const newRequest = h.state().chatRequest
  old.reject(new Error('old host unavailable'))
  await first
  assert.equal(h.state().chatRequest, newRequest)
  assert.equal(h.state().chatError, null)
  next.resolve([])
  await second
  assert.equal(h.state().chatRequest, null)
})

test('room restoration is bounded during slow responses and ignored after reset', async () => {
  const pending = deferred()
  let calls = 0
  const h = await harness({
    mine: () => {
      calls++
      return pending.promise
    }
  })
  const first = h.state().restoreRoom(room.hostApiUrl)
  await Promise.all([
    h.state().restoreRoom(room.hostApiUrl),
    h.state().restoreRoom(room.hostApiUrl)
  ])
  assert.equal(calls, 1)
  h.state().reset()
  pending.resolve(room)
  await first
  assert.equal(h.state().currentRoom, null)
  assert.equal(h.state().restoreRequest, null)
})

test('reopening restores the existing room before the public list finishes and blocks creation while checking', async () => {
  const catalog = deferred()
  const membership = deferred()
  const h = await harness({ list: () => catalog.promise, mine: () => membership.promise })
  h.state().reset()
  const refresh = h.state().refresh()
  h.state().openCreateModal()
  assert.equal(h.state().createModalOpen, false)
  membership.resolve(room)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.state().currentRoom.id, room.id)
  catalog.resolve({ rooms: [], betting: null })
  await refresh
  assert.equal(h.state().currentRoom.id, room.id)
})

test('a room on another registered host is restored on first lookup', async () => {
  const h = await harness({ mine: async (host) => (host === 'https://ph.example' ? room : null) })
  h.state().reset()
  await h.state().refresh()
  assert.equal(h.state().currentRoom.id, room.id)
})

test('restoring the saved region supersedes an unfinished startup lookup immediately', async () => {
  const old = deferred()
  const region = { selectedNodeId: 'local' }
  const h = await harness({
    mine: (host) => host === 'https://ph.example' ? Promise.resolve(room) : old.promise
  }, region)
  h.state().reset()
  const first = h.state().refresh()
  region.selectedNodeId = 'ph'
  await h.state().refresh()
  assert.equal(h.state().currentRoom.id, room.id)
  old.resolve(null)
  await first
  assert.equal(h.state().membershipCheckedFor, 'ph')
})

test('a create conflict returns to the room that owns the membership', async () => {
  const h = await harness({
    create: async () => {
      throw new Error('Leave your current custom game first')
    }
  })
  h.state().reset()
  assert.equal(await h.state().createRoom({}), true)
  assert.equal(h.state().currentRoom.id, room.id)
  assert.equal(h.state().createModalOpen, false)
  assert.equal(h.state().error, null)
})

for (const action of ['create', 'join']) {
  for (const ready of [false, true]) {
    test(action + ' room waits for game files, ready=' + ready, async () => {
      const gate = deferred()
      const modes = []
      const calls = []
      const h = await harness({
        checkFiles: (mode) => { modes.push(mode); return gate.promise },
        [action]: async (...args) => { calls.push(args); return room }
      })
      h.store.setState({ currentRoom: null, rooms: [{ ...room, mode: 'cs13_3v3' }] })
      const request = action === 'create'
        ? h.state().createRoom({ ...room, mode: 'cs13_3v3' })
        : h.state().joinRoom(room.id, 'password', room.hostApiUrl)
      await new Promise((resolve) => setImmediate(resolve))
      assert.deepEqual(modes, ['cs13_3v3'])
      assert.equal(calls.length, 0)
      gate.resolve(ready)
      assert.equal(await request, ready)
      assert.equal(calls.length, Number(ready))
    })
  }
}
