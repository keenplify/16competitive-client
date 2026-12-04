import { constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { lstat, open, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'

const MAX_CONSOLE_BYTES = 64 * 1024
let lastGameDirectory: string | null = null
let lastModDirectory = 'cstrike'

// Keep the last launch location after exit so late/manual reports include it.
export function setGameConsoleDirectory(
  directory: string,
  mod: 'cstrike' | 'cstrk13' = 'cstrike'
): void {
  lastGameDirectory = directory
  lastModDirectory = mod
}

export function redactReportLogs(logs: string): string {
  return logs
    .split('\n')
    .map((line) => {
      if (/^\[Connection diagnostic\] (?:missing|rejected)-server-password\r?$/.test(line)) {
        return line.trimEnd()
      }
      // Emit only a fixed category, never the original line: engine errors can
      // share a line with echoed commands or credentials.
      if (/no password set\.\s*clean your user\s*info/i.test(line)) {
        return '[Connection diagnostic] missing-server-password'
      }
      if (/invalid server password|bad server password/i.test(line)) {
        return '[Connection diagnostic] rejected-server-password'
      }
      return /\b(?:16competitive_auth|16c13_auth|_16c(?:_[0-9a-f]{16})?|password|rcon_password|sv_password|setinfo|m_[A-Za-z0-9]{16,}|joinToken|join_token|authorization|access_token|refresh_token)\b/i.test(
        line
      )
        ? '[redacted line containing credentials]'
        : line
    })
    .join('\n')
}

async function readReportFile(
  directory: string,
  relative: string,
  label: string,
  maxBytes: number,
  tail: boolean,
  launch?: { offset: number; at: number }
): Promise<string | null> {
  try {
    const file = await open(
      join(directory, relative),
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
    )
    try {
      const info = await file.stat()
      if (!info.isFile() || info.nlink !== 1) return null
      if (launch && info.mtimeMs + 1 < launch.at) return null
      const offset = launch && info.size >= launch.offset ? launch.offset : 0
      const size = Math.min(info.size - offset, maxBytes)
      if (launch && size === 0) return null
      const bytes = Buffer.alloc(size)
      const { bytesRead } = await file.read(
        bytes,
        0,
        size,
        tail ? Math.max(0, info.size - size) : 0
      )
      let contents = bytes.subarray(0, bytesRead).toString('utf8')
      const truncated = info.size - offset > size
      // Discard partial lines so truncation cannot hide a credential key.
      if (truncated) {
        const boundary = tail ? contents.indexOf('\n') : contents.lastIndexOf('\n')
        contents =
          boundary < 0 ? '' : tail ? contents.slice(boundary + 1) : contents.slice(0, boundary)
      }
      return `[${label}: ${relative}; modified ${info.mtime.toISOString()}${truncated ? '; truncated' : ''}]\n${redactReportLogs(contents)}`
    } finally {
      await file.close()
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    return code === 'ENOENT'
      ? null
      : `[${label}: ${relative}] Could not read (${code ?? 'unknown error'}).`
  }
}

export async function collectGameConsoleLogs(fallbackDirectory?: string): Promise<string> {
  const directory = lastGameDirectory ?? fallbackDirectory
  if (!directory) return '[qconsole.log] No game installation available.'
  const sections: string[] = []
  for (const relative of ['qconsole.log', join(lastModDirectory, 'qconsole.log')]) {
    const section = await readReportFile(
      directory,
      relative,
      'qconsole.log',
      MAX_CONSOLE_BYTES,
      true
    )
    if (section !== null) sections.push(section)
  }
  return sections.join('\n\n') || '[qconsole.log] Not found in the last game installation.'
}

/** A report runs in a different process from the game. Read only the last
 * authenticated launch for this account, including after game exit. */
export async function collectHelperConsoleLogs(
  directory: string,
  owner: string | null,
  matchId?: string
): Promise<string> {
  const missing = '[qconsole.log] No recent console output for this account and match.'
  if (!owner) return missing
  const receipt = join(directory, 'last-match-console.json')
  try {
    const stat = await lstat(receipt)
    if (!stat.isFile() || stat.size > 16384 || stat.nlink !== 1) return missing
    const file = await open(receipt, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    let record
    try {
      const bytes = Buffer.alloc(16385)
      const { bytesRead } = await file.read(bytes, 0, bytes.length, 0)
      if (bytesRead > 16384) return missing
      record = JSON.parse(bytes.subarray(0, bytesRead).toString('utf8'))
    } finally {
      await file.close()
    }
    if (
      record?.ownerHash !== createHash('sha256').update(owner).digest('hex') ||
      (matchId && matchId !== record.matchId) ||
      !Number.isSafeInteger(record.at) ||
      record.at > Date.now() ||
      Date.now() - record.at > 6 * 3600000 ||
      !['cstrike', 'cstrk13'].includes(record.gameMod) ||
      typeof record.root !== 'string' ||
      !isAbsolute(record.root) ||
      !Array.isArray(record.lengths) ||
      record.lengths.length !== 2 ||
      !record.lengths.every(
        (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
      )
    )
      return missing
    const sections: string[] = []
    const root = await realpath(record.root)
    for (const [index, name] of ['qconsole.log', join(record.gameMod, 'qconsole.log')].entries()) {
      const path = join(root, name)
      const resolved = await realpath(path).catch(() => null)
      if (!resolved || relative(root, resolved).split(sep).join('/') !== name.split(sep).join('/'))
        continue
      const section = await readReportFile(root, name, 'qconsole.log', MAX_CONSOLE_BYTES, true, {
        offset: record.lengths[index],
        at: record.at
      })
      if (section) sections.push(section)
    }
    return sections.join('\n\n') || missing
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return missing
    return '[qconsole.log] Could not read launch diagnostics.'
  }
}

// The Rust bridge limits serialized UTF-8 bytes, and the browser limits text length.
export function boundDiagnosticReply(logs: string): string {
  let end = Math.min(logs.length, 179000)
  while (Buffer.byteLength(JSON.stringify(logs.slice(0, end))) > 210000) end = Math.floor(end * 0.9)
  return logs.slice(0, end)
}
