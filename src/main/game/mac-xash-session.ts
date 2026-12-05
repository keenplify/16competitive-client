import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { systemPreferences } from 'electron'
import { fastSwitchCommands } from './fast-switch'
import { requestMacMatchConnection } from './mac-match-connection'
import { prepareMacCosmetics, type MacCosmeticSession } from './mac-cosmetic-session'
import type { VoiceTalkChannel } from './voice-ptt'
import { getSessionToken } from '../auth'
import { manualConnectionCommand, parseManualConnectionDetails } from '../../shared/matchmaking'
import type { GameSettings } from '../../shared/game-settings'
import { macGameDataRoot, macLaunchArgs } from './mac-xash'

let active: {
  id: string
  child: ChildProcess
  closed: Promise<void>
  cosmetics?: MacCosmeticSession
} | null = null

export async function updateMacHudSettings(settings: GameSettings): Promise<void> {
  await active?.cosmetics?.updateHud(settings)
}

export const ownsMacGame = (id: unknown): boolean => active !== null && active.id === id

export async function stopMacGame(): Promise<void> {
  if (!active) return
  const session = active
  session.child.kill('SIGTERM')
  const timeout = setTimeout(() => session.child.kill('SIGKILL'), 5000)
  try {
    await session.closed
  } finally {
    clearTimeout(timeout)
  }
}

export async function launchMacGame(
  settings: GameSettings,
  id: string,
  args: string[],
  onExit?: (event: { code: number | null; signal: string | null }) => void,
  assertCurrent?: () => void,
  cosmetics?: MacCosmeticSession
): Promise<void> {
  const executable = settings.cs16ExecutablePath
  if (!executable) throw new Error('Select your CS 1.6 installation in Settings.')
  const data = await macGameDataRoot(settings.cs16FolderPath)
  // Xash opens SDL microphone capture on the game thread during server sign-on.
  // Keep that thread responsive while macOS microphone access is undecided or denied.
  const voiceArgs =
    process.platform !== 'darwin' ||
    systemPreferences.getMediaAccessStatus('microphone') === 'granted'
      ? []
      : ['+voice_enable', '0']
  assertCurrent?.()
  const env = { ...process.env }
  delete env.PAPAMO_SKIN_PROBE_SESSION
  if (cosmetics) env.PAPAMO_SKIN_PROBE_SESSION = cosmetics.directory
  const clientArgs = cosmetics ? ['-clientlib', cosmetics.clientLibrary] : []
  if (process.platform === 'win32' && cosmetics) {
    const stage = dirname(join(dirname(executable), 'cstrike', cosmetics.clientLibrary))
    env.Path = stage + ';' + (env.Path ?? env.PATH ?? '')
    delete env.PATH
  }
  const child = spawn(executable, [...macLaunchArgs(data), ...clientArgs, ...voiceArgs, ...args], {
    env,
    cwd: dirname(executable),
    shell: false,
    stdio: 'ignore'
  })
  const closed = new Promise<void>((resolve) =>
    child.once('close', (code, signal) => {
      if (active?.child === child) {
        active = null
        onExit?.({ code, signal })
      }
      resolve()
    })
  )
  await new Promise<void>((resolve, reject) => {
    child.once('spawn', resolve)
    child.once('error', reject)
  })
  active = { id, child, closed, cosmetics }
}

export async function launchMacMatch(
  settings: GameSettings,
  matchId: string,
  apiUrl: string,
  onExit?: (event: { code: number | null; signal: string | null }) => void,
  browserToken?: string,
  isCurrent?: () => boolean,
  onVoicePtt?: (active: boolean, channel: VoiceTalkChannel) => void,
  onStickersUnavailable?: () => void
): Promise<void> {
  const token = browserToken ?? getSessionToken()
  if (!token || !settings.cs16ExecutablePath)
    throw new Error('Sign in and select your CS 1.6 installation.')
  const assertCurrent = (): void => {
    if ((!browserToken && getSessionToken() !== token) || (isCurrent && !isCurrent()))
      throw new Error('The match or sign-in session changed.')
  }
  const connection = await requestMacMatchConnection(apiUrl, matchId, token, assertCurrent)
  assertCurrent()
  // The backend validates admission. Use a private cfg so legacy token separators
  // survive command-line parsing. Xash requires "gs" for GoldSrc protocol 48.
  const details = parseManualConnectionDetails(connection)
  const command = [
    ...fastSwitchCommands(settings),
    manualConnectionCommand(details) + ' gs',
    ''
  ].join('\n')
  const name = '16c_join_' + randomUUID() + '.cfg'
  const file = join(dirname(settings.cs16ExecutablePath), 'cstrike', name)
  await writeFile(file, command, { flag: 'wx', mode: 0o600 })
  let cosmetics: MacCosmeticSession | undefined
  const cleanup = async (): Promise<void> => {
    await Promise.all([rm(file, { force: true }), cosmetics?.stop()])
  }
  try {
    cosmetics = await prepareMacCosmetics(
      settings,
      matchId,
      apiUrl,
      details.host,
      details.port,
      token,
      assertCurrent,
      onVoicePtt
    ).catch((error: unknown) => {
      if (process.platform === 'win32') throw error
      console.warn('[MacCosmetics] Managed enhancements unavailable; starting stock CS 1.6.')
      return undefined
    })
    if (process.platform === 'win32' && !cosmetics) throw new Error('NATIVE_HELPER_REQUIRED')
    await launchMacGame(
      settings,
      matchId,
      ['+exec', name],
      (event) => {
        void cleanup().catch(() => console.warn('Could not remove expired Xash3D connection file.'))
        onExit?.(event)
      },
      assertCurrent,
      cosmetics
    )
    if (cosmetics) {
      void cosmetics.prepareGameStickers().then((ready) => {
        if (!ready && ownsMacGame(matchId)) onStickersUnavailable?.()
      })
    }
  } catch (error) {
    await cleanup()
    throw error
  }
}
