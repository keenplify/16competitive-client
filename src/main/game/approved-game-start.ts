import { spawn } from 'node:child_process'
import { join } from 'node:path'

// Windows refuses to start a program that needs administrator rights from a
// normal process (CreateProcess error 740, which Node reports as EACCES). The
// CS 1.3 engine is such a program once its Windows XP compatibility mode is
// set. Started through the shell instead, Windows asks the player to approve.
//
// The command text below is constant. The program, its folder and its
// arguments travel in environment variables, never in the command text.
const COMMAND = [
  "$ErrorActionPreference = 'Stop'",
  '$exe = $env:GAME_START_EXE; $cwd = $env:GAME_START_CWD',
  '$list = $env:GAME_START_ARGS -split "`n"',
  'Remove-Item Env:GAME_START_EXE, Env:GAME_START_CWD, Env:GAME_START_ARGS',
  'Start-Process -FilePath $exe -ArgumentList $list -WorkingDirectory $cwd'
].join('; ')

/** Start-Process joins arguments with spaces and does not quote them. */
export const canStartWithApproval = (args: readonly string[]): boolean =>
  args.length > 0 && args.every((value) => /^[A-Za-z0-9_+\-.:/\\]+$/.test(value))

/** Whether a failed spawn is Windows saying the program needs administrator rights. */
export const needsApproval = (error: unknown, platform = process.platform): boolean =>
  platform === 'win32' && (error as NodeJS.ErrnoException | null)?.code === 'EACCES'

/**
 * Starts the program with the Windows approval prompt. Rejects when the
 * player declines, or when the arguments are not safe to pass this way.
 */
export async function startWithApproval(
  executable: string,
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<void> {
  if (process.platform !== 'win32' || !canStartWithApproval(args))
    throw new Error('Approved start unavailable')
  const powershell = join(
    process.env.SystemRoot ?? 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  )
  await new Promise<void>((resolve, reject) => {
    const child = spawn(powershell, ['-NoProfile', '-NonInteractive', '-Command', COMMAND], {
      env: {
        ...env,
        GAME_START_EXE: executable,
        GAME_START_CWD: cwd,
        GAME_START_ARGS: args.join('\n')
      },
      shell: false,
      windowsHide: true,
      stdio: 'ignore'
    })
    child.once('error', reject)
    child.once('exit', (code) =>
      code === 0 ? resolve() : reject(new Error('Approved start declined'))
    )
  })
}
