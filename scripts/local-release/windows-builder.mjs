/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { copyFile, cp, readdir, statfs } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const scripts = dirname(fileURLToPath(import.meta.url))
const encode = (code) =>
  Buffer.from("$ProgressPreference='SilentlyContinue';" + code, 'utf16le').toString('base64')

/** The Windows half on a Linux host: a dedicated VM reached over loopback SSH. */
function vmBuilder({ run, capture, state }) {
  const trust = [
    '-i',
    join(state, 'windows/ssh-key'),
    '-o',
    'BatchMode=yes',
    '-o',
    `UserKnownHostsFile=${join(state, 'windows/known_hosts')}`,
    '-o',
    'StrictHostKeyChecking=yes'
  ]
  const powershell = (code) =>
    run('ssh', [
      ...trust,
      '-o',
      'ConnectTimeout=10',
      '-p',
      '2222',
      'build@127.0.0.1',
      'powershell.exe',
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-EncodedCommand',
      encode(code)
    ])
  const scp = (...args) => run('scp', ['-P', '2222', ...trust, ...args])
  const send = (guest, ...paths) => scp('-r', ...paths, `build@127.0.0.1:${guest}/`)
  return {
    async prepare(kind, commit) {
      // Asked before the long Linux half; the VM setup does not install it.
      if (kind === 'helper')
        powershell(
          "if (!(Get-Command pwsh.exe -ErrorAction SilentlyContinue)) { [Console]::Error.WriteLine('Install PowerShell 7 in the Windows build VM first; see docs/local-release.md.'); exit 1 }"
        )
      const guest = `C:/16c-build/jobs/${kind}-${commit}`
      powershell(`New-Item -ItemType Directory -Force '${guest}' | Out-Null`)
      send(guest, join(scripts, 'windows-prune.ps1'))
      powershell(
        `& '${guest}/windows-prune.ps1' -CurrentJob '${kind}-${commit}'; if (!$?) { exit 1 }`
      )
      return guest
    },
    async build(guest, kind, commit, buildWebHelper) {
      powershell(
        `& '${guest}/windows-build.ps1' -Kind '${kind}' -Commit '${commit}' -BuildWebHelper $${buildWebHelper}; if (!$?) { exit 1 }`
      )
    },
    async preflight() {
      const domain = ['-c', 'qemu:///session']
      const name = '16competitive-build-win11'
      if (capture('virsh', [...domain, 'domstate', name]) === 'shut off')
        run('virsh', [...domain, 'start', name])
      const deadline = Date.now() + 180_000
      while (true) {
        try {
          powershell(
            "$env:Path='C:\\16c-build\\tools\\node;C:\\Program Files\\Git\\cmd;'+$env:USERPROFILE+'\\.cargo\\bin;'+$env:Path; $ErrorActionPreference='Stop'; if (!(Test-Path C:\\16c-build\\ready)) { throw 'Windows build tools are not ready' }; node --version; cargo --version; git --version"
          )
          return
        } catch {
          if (Date.now() >= deadline)
            throw new Error(
              'Windows build tools are not ready or VM SSH is unavailable. Finish Windows setup and check C:\\16c-build\\bootstrap.log; see docs/local-release.md.'
            )
          console.log('Waiting for the Windows build VM to finish starting...')
          await new Promise((done) => setTimeout(done, 5000))
        }
      }
    },
    async send(guest, ...paths) {
      send(guest, ...paths)
    },
    async collect(guest, directory) {
      scp(`build@127.0.0.1:${guest}/artifacts/*`, directory)
    }
  }
}

// Docker's images and volumes took 14 GB, and a build folder several more.
const neededGigabytes = 25

/** The Windows half on a Windows host: the same scripts, run on this PC. */
function hostBuilder({ run, capture }) {
  const powershell = (code) =>
    run('pwsh.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-EncodedCommand',
      encode(code)
    ])
  const quote = (path) => `'${path.replaceAll("'", "''")}'`
  return {
    // The work folder of this build; see work-folder.mjs for its removal.
    prepare: async (_kind, _commit, work) => work,
    async build(guest, kind, commit, buildWebHelper) {
      powershell(
        `& ${quote(join(guest, 'windows-build.ps1'))} -Kind '${kind}' -Commit '${commit}' -BuildWebHelper $${buildWebHelper} -Folder ${quote(guest)}; if (!$?) { exit 1 }`
      )
    },
    async preflight() {
      const disk = await statfs(tmpdir())
      const free = Math.floor((disk.bavail * disk.bsize) / 1024 ** 3)
      if (free < neededGigabytes)
        throw new Error(
          `The release needs ${neededGigabytes} GB free for temporary files; ${tmpdir()} has ${free} GB`
        )
      try {
        capture('pwsh.exe', ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major'])
      } catch {
        throw new Error('PowerShell 7 (pwsh) is required for releases on Windows')
      }
      if (Number(process.versions.node.split('.')[0]) < 22)
        throw new Error('Node 22 or newer is required')
      const targets = capture('rustup', ['target', 'list', '--installed']).split(/\s+/)
      for (const target of ['x86_64-pc-windows-msvc', 'i686-pc-windows-msvc'])
        if (!targets.includes(target))
          throw new Error(`Rust target is missing. Run: rustup target add ${target}`)
      capture('git', ['lfs', 'version'])
      powershell(`& ${quote(join(scripts, 'windows-build.ps1'))} -CheckOnly`)
    },
    async send(guest, ...paths) {
      for (const path of paths)
        if (path !== join(guest, basename(path)))
          await cp(path, join(guest, basename(path)), { recursive: true })
    },
    async collect(guest, directory) {
      const artifacts = join(guest, 'artifacts')
      for (const name of await readdir(artifacts))
        await copyFile(join(artifacts, name), join(directory, name))
    }
  }
}

export const windowsBuilder = (tools) =>
  process.platform === 'win32' ? hostBuilder(tools) : vmBuilder(tools)
