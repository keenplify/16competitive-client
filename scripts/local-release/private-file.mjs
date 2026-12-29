/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { execFileSync } from 'node:child_process'
import { lstat, readFile } from 'node:fs/promises'

// Windows has no owner-only mode bits, so read the access list instead. Only the
// current user, SYSTEM and the Administrators group may have access.
const windowsCheck = `
$ErrorActionPreference = 'Stop'
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$security = [IO.FileSystemAclExtensions]::GetAccessControl([IO.FileInfo]::new($env:PRIVATE_FILE_PATH))
$type = [Security.Principal.SecurityIdentifier]
if ($security.GetOwner($type).Value -ne $sid.Value) { exit 3 }
foreach ($rule in $security.GetAccessRules($true, $true, $type)) {
  if ($rule.AccessControlType -eq 'Allow' -and $rule.IdentityReference.Value -notin @($sid.Value, 'S-1-5-18', 'S-1-5-32-544')) { exit 3 }
}
exit 0
`

function windowsFileIsPrivate(path) {
  try {
    execFileSync(
      'pwsh.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-EncodedCommand',
        Buffer.from(windowsCheck, 'utf16le').toString('base64')
      ],
      { env: { ...process.env, PRIVATE_FILE_PATH: path }, stdio: 'ignore', timeout: 30_000 }
    )
    return true
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('PowerShell 7 (pwsh) is required for releases')
    return false
  }
}

/** Reads a credential only when it is a regular file that nobody else can open. */
export async function readPrivateFile(path) {
  const meta = await lstat(path)
  const ownerOnly =
    process.platform === 'win32'
      ? meta.isFile() && !meta.isSymbolicLink() && windowsFileIsPrivate(path)
      : meta.uid === process.getuid() && !(meta.mode & 0o077)
  if (!meta.isFile() || meta.isSymbolicLink() || !ownerOnly)
    throw new Error(`Release credential must be an owner-only regular file: ${path}`)
  return readFile(path, 'utf8')
}
