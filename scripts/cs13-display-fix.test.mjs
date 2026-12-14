/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import {
  Cs13DisplayFix,
  DXWND_FILES,
  cs13GameProcess,
  dxwndProfile,
  dxwndWindow,
  parseCs13EngineMode,
  retargetDxwndProfile
} from '../src/main/game/cs13-display-fix.ts'

const game = 'C:\\Games\\Counter-Strike 1.3\\hl.exe'
const bundled = resolve('resources/dxwnd')

// A stand-in for child_process.spawn: records the calls; "/E" ends the running instance.
function fakeSpawn() {
  const calls = []
  let server = null
  const spawn = (executable, args, options) => {
    const child = new EventEmitter()
    child.exitCode = null
    child.kill = () => {
      child.exitCode = 1
      child.emit('exit', 1)
    }
    calls.push({ executable, args, cwd: options.cwd })
    queueMicrotask(() => child.emit('spawn'))
    if (args[0] === '/E')
      queueMicrotask(() => {
        server?.kill()
        child.emit('exit', 0)
      })
    else server = child
    return child
  }
  return { spawn, calls }
}

test('the bundled DxWnd files are the pinned release', async () => {
  for (const [name, hash] of Object.entries(DXWND_FILES)) {
    const bytes = await readFile(join(bundled, name))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash, name)
  }
})

test('the profile names only the game executable and carries no launch command', () => {
  const profile = dxwndProfile(game)
  assert.match(profile, /^path0=C:\\Games\\Counter-Strike 1\.3\\hl\.exe\r$/m)
  assert.match(profile, /^launchpath0=\r$/m)
  assert.match(profile, /^cmdline0=\r$/m)
  assert.doesNotMatch(profile, /connect|password/i)
})

test('a path that could add lines or leave the profile is refused', () => {
  for (const path of [
    'hl.exe',
    '/usr/bin/hl',
    'C:\\Games\\hl.exe\r\ntitle1=x',
    'C:\\Games\\"hl".exe',
    'C:\\Games\\hl.dll',
    `C:\\${'a'.repeat(300)}\\hl.exe`
  ])
    assert.throws(() => dxwndProfile(path), /Invalid game executable path/, path)
})

test('a partner starter program is replaced by the engine it launches', () => {
  const starter = 'C:\\Games\\cs13\\OlagueRCStrike13.exe'
  const engine = 'C:\\Games\\cs13\\hl.exe'
  assert.equal(
    cs13GameProcess(starter, (path) => path === engine),
    engine
  )
  assert.equal(
    cs13GameProcess(
      starter.toUpperCase(),
      (path) => path.toLowerCase() === engine.toLowerCase()
    ).toLowerCase(),
    engine.toLowerCase()
  )
  // Without the engine beside it, or for any other executable, nothing changes.
  assert.equal(
    cs13GameProcess(starter, () => false),
    starter
  )
  assert.equal(
    cs13GameProcess('C:\\Games\\cs13\\cstrike.exe', () => true),
    'C:\\Games\\cs13\\cstrike.exe'
  )
  assert.equal(
    cs13GameProcess(engine, () => true),
    engine
  )
})

test('other platforms never run it', async () => {
  const { spawn, calls } = fakeSpawn()
  const fix = new Cs13DisplayFix({
    platform: 'linux',
    sourceDirectory: bundled,
    workDirectory: join(tmpdir(), 'unused'),
    spawn
  })
  assert.equal(await fix.start(game), false)
  assert.equal(calls.length, 0)
})

test('Windows installs verified files, runs DxWnd hidden once per game and ends it', async () => {
  const work = await mkdtemp(join(tmpdir(), '16c-dxwnd-'))
  const { spawn, calls } = fakeSpawn()
  const fix = new Cs13DisplayFix({
    platform: 'win32',
    sourceDirectory: bundled,
    workDirectory: work,
    spawn,
    settleMs: 0
  })
  try {
    assert.equal(await fix.start(game), true)
    assert.equal(await fix.start(game), true)
    // A leftover instance is ended first, then DxWnd is started once.
    assert.equal(calls.length, 2)
    assert.deepEqual(calls[0].args, ['/E'])
    assert.deepEqual(calls[1].args, ['/C:16competitive.ini', '/T', '/X', '/Q', '/N'])
    assert.equal(calls[1].executable, join(work, 'dxwnd.exe'))
    assert.equal(calls[1].cwd, work)
    assert.equal(await readFile(join(work, '16competitive.ini'), 'latin1'), dxwndProfile(game))

    // A changed copy is replaced before it runs again.
    await fix.stop()
    assert.deepEqual(calls[2].args, ['/E'])
    await writeFile(join(work, 'dxwnd.dll'), 'tampered')
    assert.equal(await fix.start(game), true)
    const dll = await readFile(join(work, 'dxwnd.dll'))
    assert.equal(createHash('sha256').update(dll).digest('hex'), DXWND_FILES['dxwnd.dll'])
    await fix.stop()
  } finally {
    await rm(work, { recursive: true, force: true })
  }
})

test('a missing or changed bundle leaves the game to start without the fix', async () => {
  const work = await mkdtemp(join(tmpdir(), '16c-dxwnd-'))
  const source = await mkdtemp(join(tmpdir(), '16c-dxwnd-src-'))
  const { spawn, calls } = fakeSpawn()
  const warn = console.warn
  console.warn = () => undefined
  try {
    await writeFile(join(source, 'dxwnd.exe'), 'not dxwnd')
    await writeFile(join(source, 'dxwnd.dll'), 'not dxwnd')
    const fix = new Cs13DisplayFix({
      platform: 'win32',
      sourceDirectory: source,
      workDirectory: work,
      spawn,
      settleMs: 0
    })
    assert.equal(await fix.start(game), false)
    assert.equal(calls.length, 0)
  } finally {
    console.warn = warn
    await rm(work, { recursive: true, force: true })
    await rm(source, { recursive: true, force: true })
  }
})

test("a player's profile keeps its settings and only follows the game executable", () => {
  const own = dxwndProfile('C:\\Old\\hl.exe').replace('flagg0=1140850688', 'flagg0=1275199488')
  const moved = retargetDxwndProfile(own, 'C:\\Games\\$1 CS\\hl.exe')
  assert.match(moved, /^path0=C:\\Games\\\$1 CS\\hl\.exe\r$/m)
  assert.match(moved, /^flagg0=1275199488\r$/m)
  assert.equal(retargetDxwndProfile('not a profile', game), null)
  assert.equal(retargetDxwndProfile('[target]\r\ntitle0=x\r\n', game), null)
  assert.throws(() => retargetDxwndProfile(own, 'hl.exe'))
})

test('editing opens DxWnd visibly, and the edited profile survives later starts until reset', async () => {
  const work = await mkdtemp(join(tmpdir(), '16c-dxwnd-'))
  const { spawn, calls } = fakeSpawn()
  try {
    const fix = new Cs13DisplayFix({
      platform: 'win32',
      sourceDirectory: bundled,
      workDirectory: work,
      spawn,
      settleMs: 0
    })
    const ini = join(work, '16competitive.ini')
    assert.equal(await fix.edit(game), true)
    assert.deepEqual(calls.at(-1).args, ['/C:16competitive.ini'])
    // A game started while the window is open uses it and leaves unsaved work alone.
    const before = calls.length
    assert.equal(await fix.start(game), true)
    assert.equal(calls.length, before)

    // The player saves a change in DxWnd and closes it.
    const own = dxwndProfile(game).replace('flagg0=1140850688', 'flagg0=1275199488')
    await writeFile(ini, own, 'latin1')
    await fix.stop()
    assert.equal(await fix.start(game), true)
    assert.deepEqual(calls.at(-1).args, ['/C:16competitive.ini', '/T', '/X', '/Q', '/N'])
    assert.equal(await readFile(ini, 'latin1'), own)

    // A profile DxWnd cannot have written falls back to the launcher's own.
    await fix.stop()
    await writeFile(ini, 'broken', 'latin1')
    assert.equal(await fix.start(game), true)
    assert.equal(await readFile(ini, 'latin1'), dxwndProfile(game))

    await writeFile(ini, own, 'latin1')
    assert.equal(await fix.reset(), true)
    assert.equal(await fix.start(game), true)
    assert.equal(await readFile(ini, 'latin1'), dxwndProfile(game))
    await fix.stop()
  } finally {
    await rm(work, { recursive: true, force: true })
  }
})

test('editing and resetting do nothing away from Windows', async () => {
  const { spawn, calls } = fakeSpawn()
  const fix = new Cs13DisplayFix({
    platform: 'linux',
    sourceDirectory: bundled,
    workDirectory: join(tmpdir(), '16c-dxwnd-unused'),
    spawn
  })
  assert.equal(await fix.edit(game), false)
  assert.equal(await fix.reset(), false)
  assert.equal(calls.length, 0)
})

test('the game window is its own size, centred, and only when it fits the display', () => {
  assert.deepEqual(dxwndWindow({ width: 1280, height: 960 }, { width: 1920, height: 1080 }), {
    x: 320,
    y: 60,
    width: 1280,
    height: 960
  })
  assert.deepEqual(dxwndWindow({ width: 1024, height: 768 }, { width: 1366, height: 768 }), {
    x: 171,
    y: 0,
    width: 1024,
    height: 768
  })
  // A resolution the display cannot hold, or a broken one, keeps real full screen.
  for (const [game, display] of [
    [
      { width: 1280, height: 960 },
      { width: 1366, height: 768 }
    ],
    [
      { width: 1600, height: 1200 },
      { width: 1920, height: 1080 }
    ],
    [
      { width: 0, height: 0 },
      { width: 1920, height: 1080 }
    ],
    [
      { width: 1280.5, height: 960 },
      { width: 1920, height: 1080 }
    ]
  ])
    assert.equal(dxwndWindow(game, display), null)
})

test('the saved game resolution is read from the registry listing, else the engine default', () => {
  const listing = [
    '',
    'HKEY_CURRENT_USER\\Software\\Valve\\Half-Life\\Settings',
    '    EngineModeW    REG_DWORD    0x500',
    '    EngineModeH    REG_DWORD    0x3c0',
    '    EngineModeWindowed    REG_DWORD    0x0',
    ''
  ].join('\r\n')
  assert.deepEqual(parseCs13EngineMode(listing), { width: 1280, height: 960 })
  assert.deepEqual(parseCs13EngineMode(''), { width: 640, height: 480 })
  assert.deepEqual(parseCs13EngineMode('    EngineModeW    REG_DWORD    0x500\r\n'), {
    width: 640,
    height: 480
  })
})

test('the borderless profile changes only the window settings', () => {
  const game = 'C:\\Games\\hl.exe'
  const saved = dxwndProfile(game).split('\r\n')
  const borderless = dxwndProfile(game, { x: 320, y: 60, width: 1280, height: 960 }).split('\r\n')
  assert.equal(saved.length, borderless.length)
  // Keep equal to borderless_profile_changes_only_the_window_settings in the web helper.
  assert.deepEqual(
    borderless.filter((line, index) => line !== saved[index]),
    [
      'coord0=0',
      'flag0=538968098',
      'flagg0=1275199488',
      'posx0=320',
      'posy0=60',
      'sizx0=1280',
      'sizy0=960'
    ]
  )
})

test('a launch writes the borderless profile when the launcher knows the game window', async () => {
  const work = await mkdtemp(join(tmpdir(), 'cs13-fix-window-'))
  try {
    const game = 'C:\\Games\\hl.exe'
    const window = { x: 320, y: 60, width: 1280, height: 960 }
    const { spawn } = fakeSpawn()
    const fix = new Cs13DisplayFix({
      platform: 'win32',
      sourceDirectory: resolve('resources/dxwnd'),
      workDirectory: work,
      spawn,
      settleMs: 0,
      window: async () => window
    })
    assert.equal(await fix.start(game), true)
    assert.equal(
      await readFile(join(work, '16competitive.ini'), 'latin1'),
      dxwndProfile(game, window)
    )
    await fix.stop()
  } finally {
    await rm(work, { recursive: true, force: true })
  }
})
