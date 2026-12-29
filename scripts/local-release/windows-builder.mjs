/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { copyFile, cp, mkdir, readdir, rm } from 'node:fs/promises'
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
  return {
    powershell,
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
      scp('-r', ...paths, `build@127.0.0.1:${guest}/`)
    },
    async collect(guest, directory) {
      scp(`build@127.0.0.1:${guest}/artifacts/*`, directory)
    }
  }
}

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
  return {
    powershell,
    async preflight() {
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
      powershell(`& '${join(scripts, 'windows-build.ps1').replaceAll("'", "''")}' -CheckOnly`)
    },
    async send(guest, ...paths) {
      await mkdir(guest, { recursive: true })
      for (const path of paths) await cp(path, join(guest, basename(path)), { recursive: true })
    },
    async collect(guest, directory) {
      const artifacts = join(guest, 'artifacts')
      for (const name of await readdir(artifacts))
        await copyFile(join(artifacts, name), join(directory, name))
      // Sources and their build output take several GB for every release.
      await rm(join(guest, 'source'), { recursive: true, force: true, maxRetries: 5 })
      await rm(join(guest, 'source.tar'), { force: true })
    }
  }
}

export const windowsBuilder = (tools) =>
  process.platform === 'win32' ? hostBuilder(tools) : vmBuilder(tools)
