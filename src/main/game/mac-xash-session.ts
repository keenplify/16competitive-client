import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { systemPreferences } from 'electron'
import { fastSwitchCommands } from './fast-switch'
import { requestMacMatchConnection } from './mac-match-connection'
import { getSessionToken } from '../auth'
import { manualConnectionCommand } from '../../shared/matchmaking'
import type { GameSettings } from '../../shared/game-settings'
import { macGameDataRoot, macLaunchArgs } from './mac-xash'

let active: { id: string; child: ChildProcess; closed: Promise<void> } | null = null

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
  assertCurrent?: () => void
): Promise<void> {
  const executable = settings.cs16ExecutablePath
  if (!executable) throw new Error('Select your CS 1.6 installation in Settings.')
  const data = await macGameDataRoot(settings.cs16FolderPath)
  // Xash opens SDL microphone capture on the game thread during server sign-on.
  // Keep that thread responsive while macOS microphone access is undecided or denied.
  const voiceArgs =
    systemPreferences.getMediaAccessStatus('microphone') === 'granted' ? [] : ['+voice_enable', '0']
  assertCurrent?.()
  const child = spawn(executable, [...macLaunchArgs(data), ...voiceArgs, ...args], {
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
  active = { id, child, closed }
}

export async function launchMacMatch(
  settings: GameSettings,
  matchId: string,
  apiUrl: string,
  onExit?: (event: { code: number | null; signal: string | null }) => void,
  browserToken?: string,
  isCurrent?: () => boolean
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
  const command = [
    ...fastSwitchCommands(settings),
    manualConnectionCommand(connection) + ' gs',
    ''
  ].join('\n')
  const name = '16c_join_' + randomUUID() + '.cfg'
  const file = join(dirname(settings.cs16ExecutablePath), 'cstrike', name)
  await writeFile(file, command, { flag: 'wx', mode: 0o600 })
  const cleanup = (): Promise<void> => rm(file, { force: true })
  try {
    await launchMacGame(
      settings,
      matchId,
      ['+exec', name],
      (event) => {
        void cleanup().catch(() => console.warn('Could not remove expired Xash3D connection file.'))
        onExit?.(event)
      },
      assertCurrent
    )
  } catch (error) {
    await cleanup()
    throw error
  }
}
