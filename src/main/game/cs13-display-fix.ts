import { spawn as spawnProcess, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { isAbsolute, join, win32 } from 'node:path'

// On Windows 11 Counter-Strike 1.3 shows a black screen as soon as its menu opens (Esc in a game).
// DxWnd fixes that when it is running and has a profile for the game's executable: it hooks the
// process by path, so the game is still started the usual way and no launch argument, password or
// token ever reaches DxWnd or its profile. Windows only; other platforms do not have the problem.

/** DxWnd v2.06.16, unmodified. See resources/dxwnd/README.md. */
export const DXWND_FILES = {
  'dxwnd.exe': 'd8d2f25be8ec746b6df31754a2e6c91b562b6c65ab1475d673fa95bf1b34cb82',
  'dxwnd.dll': '73b3f9a9e8ef0c3beb220753320c7f3e28d6e4be8a8459d18da7f2e3a9d09abe'
} as const

const PROFILE_NAME = '16competitive.ini'
// Present once the player has opened the profile in DxWnd. From then on the profile is theirs:
// the launcher only keeps its target pointing at the game and never rewrites their settings.
const EDITED_MARKER = 'profile-edited'
const MAX_PROFILE_BYTES = 256 * 1024

// The profile that fixes the menu, exported from a working DxWnd setup: no early hook, not
// windowed, native screen resolution with the aspect ratio kept. The flag words are DxWnd's own
// encoding of those choices and are copied as they were saved.
const PROFILE_SETTINGS = [
  'startfolder0=',
  'launchpath0=',
  'cmdline0=',
  'ver0=0',
  'monitorid0=-1',
  'filterid0=0',
  'renderer0=3',
  'coord0=3',
  'flag0=673185824',
  'flagg0=1140850688',
  'flagh0=18',
  'flagi0=136445956',
  'flagj0=4224',
  'flagk0=65536',
  'flagl0=0',
  'flagm0=33554432',
  'flagn0=17825796',
  'flago0=0',
  'flagp0=8192',
  'flagq0=0',
  'flagr0=4194432',
  'flags0=0',
  'flagt0=0',
  'flagu0=0',
  'flagv0=-2147475456',
  'flagw0=1048576',
  'flagx0=0',
  'flagy0=0',
  'tflag0=0',
  'tflagb0=0',
  'dflag0=0',
  'dflagb0=0',
  'posx0=50',
  'posy0=50',
  'sizx0=800',
  'sizy0=600',
  'maxfps0=0',
  'initts0=0',
  'winver0=0',
  'swapeffect0=0',
  'maxddinterface0=7',
  'slowratio0=2',
  'scanline0=0',
  'initresw0=800',
  'initresh0=600'
]

/** A Windows path that can stand alone on one line of an INI file. */
const isProfilePath = (path: string): boolean =>
  /^[A-Za-z]:\\[^\r\n"<>|?*\0]+\.exe$/i.test(path) && path.length <= 259

/** The DxWnd configuration with one target: the game's executable. */
/**
 * The process the fix has to attach to. A partner starter program launches `hl.exe` beside
 * itself and exits, so the profile names that engine; any other executable is the game itself.
 */
export function cs13GameProcess(executablePath: string, exists: (path: string) => boolean): string {
  if (win32.basename(executablePath).toLowerCase() !== 'olaguercstrike13.exe') return executablePath
  const engine = win32.join(win32.dirname(executablePath), 'hl.exe')
  return exists(engine) ? engine : executablePath
}

/** Where the game's borderless window goes: its own resolution, centred on the display. */
export interface DxwndWindow {
  x: number
  y: number
  width: number
  height: number
}

interface Size {
  width: number
  height: number
}

/** Null when the game's resolution does not fit the display; the game then keeps real full screen. */
export function dxwndWindow(game: Size, display: Size): DxwndWindow | null {
  const sizes = [game.width, game.height, display.width, display.height]
  if (!sizes.every((size) => Number.isInteger(size) && size >= 0)) return null
  const fits =
    game.width >= 320 &&
    game.height >= 200 &&
    game.width <= display.width &&
    game.height <= display.height
  if (!fits) return null
  return {
    x: Math.floor((display.width - game.width) / 2),
    y: Math.floor((display.height - game.height) / 2),
    width: game.width,
    height: game.height
  }
}

/**
 * The game's saved resolution from `reg.exe query` output for its settings key, else the
 * engine's own default.
 */
export function parseCs13EngineMode(output: string): Size {
  const read = (name: string): number | null => {
    const match = new RegExp(`^\\s*${name}\\s+REG_DWORD\\s+(0x[0-9a-f]+|\\d+)(?:\\s|$)`, 'im').exec(
      output
    )
    const value = match ? Number(match[1]) : NaN
    return Number.isInteger(value) ? value : null
  }
  const width = read('EngineModeW')
  const height = read('EngineModeH')
  return width === null || height === null ? { width: 640, height: 480 } : { width, height }
}

/**
 * A saved setting as the borderless profile has it. The game runs in a borderless window and the
 * display never changes mode, which is what blacks out the menu. Verified on Windows 11 with the
 * OpenGL renderer through map, menu and resume:
 * - flag0: the saved value without CLIENTREMAPPING, which misplaces the menu's own buttons, and
 *   with SETDPIAWARE so the sizes below are real pixels on a scaled display.
 * - flagg0: the saved value plus WINDOWIZE and HOOKOPENGL.
 * - coord0=0 with an explicit position and size. The size has to be the game's resolution: the
 *   picture is not scaled, and any other size leaves it cropped after the menu closes.
 * Keep equal to `windowed` in web-helper/src/cs13_menu_fix.rs.
 */
function windowedSetting(line: string, window: DxwndWindow): string {
  switch (line.slice(0, line.indexOf('='))) {
    case 'flag0':
      return 'flag0=538968098'
    case 'flagg0':
      return 'flagg0=1275199488'
    case 'coord0':
      return 'coord0=0'
    case 'posx0':
      return `posx0=${window.x}`
    case 'posy0':
      return `posy0=${window.y}`
    case 'sizx0':
      return `sizx0=${window.width}`
    case 'sizy0':
      return `sizy0=${window.height}`
    default:
      return line
  }
}

export function dxwndProfile(executablePath: string, window: DxwndWindow | null = null): string {
  if (!isProfilePath(executablePath)) throw new Error('Invalid game executable path')
  return [
    '[window]',
    'showhelp=NO',
    '[target]',
    'title0=Counter-Strike 1.3',
    `path0=${executablePath}`,
    ...PROFILE_SETTINGS.map((line) => (window ? windowedSetting(line, window) : line)),
    ''
  ].join('\r\n')
}

/**
 * The player's own profile with its first target pointed at this executable, or null when the
 * text is not a profile DxWnd wrote for one.
 */
export function retargetDxwndProfile(profile: string, executablePath: string): string | null {
  if (!isProfilePath(executablePath)) throw new Error('Invalid game executable path')
  if (profile.length > MAX_PROFILE_BYTES || !/^\[target\]\s*$/m.test(profile)) return null
  const line = /^path0=.*$/m
  // A function, so "$" in a folder name is not read as a replacement pattern.
  return line.test(profile) ? profile.replace(line, () => `path0=${executablePath}`) : null
}

const sha256 = async (path: string): Promise<string | null> => {
  try {
    return createHash('sha256')
      .update(await readFile(path))
      .digest('hex')
  } catch {
    return null
  }
}

export interface Cs13DisplayFixOptions {
  platform: NodeJS.Platform
  /** Where the bundled DxWnd files are. */
  sourceDirectory: string
  /** A launcher-owned folder DxWnd runs from; its profile has to be beside it. */
  workDirectory: string
  spawn?: typeof spawnProcess
  /** How long DxWnd is given to be up before the game starts. */
  settleMs?: number
  /** The borderless window for this launch; null or absent leaves the game in real full screen. */
  window?: () => Promise<DxwndWindow | null>
}

export class Cs13DisplayFix {
  private process: ChildProcess | null = null
  private target: string | null = null
  /** True while the running DxWnd is the visible one the player edits the profile in. */
  private editing = false
  private queue: Promise<void> = Promise.resolve()
  private readonly options: Cs13DisplayFixOptions

  constructor(options: Cs13DisplayFixOptions) {
    this.options = options
  }

  /**
   * Makes sure DxWnd is running for this executable. The fix is optional: a failure is reported
   * to the caller as false and never stops the game from starting.
   */
  start(executablePath: string): Promise<boolean> {
    return this.run('start', () => this.startNow(executablePath))
  }

  stop(): Promise<void> {
    this.queue = this.queue.then(() => this.stopNow())
    return this.queue
  }

  /**
   * Opens DxWnd's own window on the profile so the player can change it. Their changes are kept
   * from then on. The open window also applies the fix, so a game can be started while it is up.
   */
  edit(executablePath: string): Promise<boolean> {
    return this.run('open for editing', () => this.startNow(executablePath, true))
  }

  /** Puts the launcher's own profile back. */
  reset(): Promise<boolean> {
    return this.run('reset', async () => {
      if (this.options.platform !== 'win32') return false
      await this.stopNow()
      await rm(join(this.options.workDirectory, EDITED_MARKER), { force: true })
      await rm(join(this.options.workDirectory, PROFILE_NAME), { force: true })
      return true
    })
  }

  private run(what: string, action: () => Promise<boolean>): Promise<boolean> {
    const result = this.queue.then(action)
    this.queue = result.then(
      () => undefined,
      () => undefined
    )
    return result.catch((error: unknown) => {
      console.warn(`[CS13] Display fix could not ${what}`, {
        reason: error instanceof Error ? error.message : 'unknown'
      })
      return false
    })
  }

  /** The profile to run with: the player's own once they have edited it, else the launcher's. */
  private async profileFor(executablePath: string, edit: boolean): Promise<string> {
    const directory = this.options.workDirectory
    const marker = join(directory, EDITED_MARKER)
    const edited = (await sha256(marker)) !== null
    if (edited) {
      const saved = await readFile(join(directory, PROFILE_NAME), 'latin1').catch(() => null)
      const own = saved === null ? null : retargetDxwndProfile(saved, executablePath)
      if (own !== null) return own
    }
    if (edit && !edited) await writeFile(marker, '')
    const window = this.options.window ? await this.options.window().catch(() => null) : null
    return dxwndProfile(executablePath, window)
  }

  private async startNow(executablePath: string, edit = false): Promise<boolean> {
    if (this.options.platform !== 'win32') return false
    const running = this.process !== null && this.process.exitCode === null
    // The editing window applies the fix as well; a game start leaves it, and unsaved work, alone.
    if (running && this.target === executablePath && (this.editing || !edit)) return true
    await this.stopNow()

    const directory = this.options.workDirectory
    if (!isAbsolute(directory)) throw new Error('Invalid DxWnd folder')
    await mkdir(directory, { recursive: true })
    for (const [name, hash] of Object.entries(DXWND_FILES)) {
      const installed = join(directory, name)
      if ((await sha256(installed)) === hash) continue
      const source = join(this.options.sourceDirectory, name)
      if ((await sha256(source)) !== hash) throw new Error(`Bundled ${name} is missing or changed`)
      const temporary = `${installed}.${process.pid}.tmp`
      await copyFile(source, temporary)
      await rename(temporary, installed)
      // The copy is what runs, so it is checked as well.
      if ((await sha256(installed)) !== hash) throw new Error(`Could not verify ${name}`)
    }
    await writeFile(
      join(directory, PROFILE_NAME),
      await this.profileFor(executablePath, edit),
      'latin1'
    )
    // A launcher that was killed leaves its DxWnd behind with an old profile; end it first.
    await this.quitInstance()

    // /T /X: in the background with no tray icon. /Q: no message boxes. /N: no icon animation.
    // Editing shows DxWnd's ordinary window instead.
    const child = (this.options.spawn ?? spawnProcess)(
      join(directory, 'dxwnd.exe'),
      edit ? [`/C:${PROFILE_NAME}`] : [`/C:${PROFILE_NAME}`, '/T', '/X', '/Q', '/N'],
      { cwd: directory, shell: false, detached: false, stdio: 'ignore', windowsHide: !edit }
    )
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve)
      child.once('error', reject)
    })
    child.once('exit', () => {
      if (this.process === child) {
        this.process = null
        this.target = null
        this.editing = false
      }
    })
    this.process = child
    this.target = executablePath
    this.editing = edit
    await new Promise((resolve) => setTimeout(resolve, this.options.settleMs ?? 750))
    return child.exitCode === null
  }

  /** Asks any running DxWnd to end, DxWnd's own way, and waits briefly for the request to run. */
  private async quitInstance(): Promise<void> {
    try {
      const quit = (this.options.spawn ?? spawnProcess)(
        join(this.options.workDirectory, 'dxwnd.exe'),
        ['/E'],
        { cwd: this.options.workDirectory, shell: false, stdio: 'ignore', windowsHide: true }
      )
      await Promise.race([
        new Promise<void>((resolve) => {
          quit.once('exit', () => resolve())
          quit.once('error', () => resolve())
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 3000))
      ])
    } catch {
      /* nothing to end, or it cannot be asked; the caller carries on */
    }
  }

  private async stopNow(): Promise<void> {
    const child = this.process
    this.process = null
    this.target = null
    this.editing = false
    if (!child || child.exitCode !== null) return
    const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()))
    await this.quitInstance()
    const timedOut = await Promise.race([
      exited.then(() => false),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 3000))
    ])
    if (timedOut) child.kill()
  }
}
