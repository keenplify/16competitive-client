/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { closeSync, openSync } from 'node:fs'
import { copyFile, mkdir, readdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** Downloads of Cargo, npm and Electron on a Windows host, kept between releases. */
export const cacheVolume = '16c-release-cache'

const environment = [
  'HOME=/tmp',
  'CARGO_HOME=/cache/cargo',
  'npm_config_cache=/cache/npm',
  'XDG_CACHE_HOME=/cache',
  'ELECTRON_CACHE=/cache/electron',
  'ELECTRON_BUILDER_CACHE=/cache/electron-builder',
  'CSC_IDENTITY_AUTO_DISCOVERY=false',
  'APPIMAGE_EXTRACT_AND_RUN=1'
]
const settings = (values) =>
  Object.entries(values).flatMap(([key, value]) => ['-e', `${key}=${value}`])
const fixed = environment.flatMap((value) => ['-e', value])
// The Rust tests allow a few seconds for files to appear, and a busy disk can
// pause for longer than that. Packaging needs more room than memory offers.
const temporary = (image) =>
  image.startsWith('helper-') ? ['--tmpfs', '/tmp:rw,exec,mode=1777'] : []

/** Linux host: containers work directly on folders of this PC. */
async function folderWorkspace({ run, state, job, archive, approved }) {
  const cache = join(state, 'cache')
  const source = join(job, 'source')
  await mkdir(cache, { recursive: true })
  await rm(source, { recursive: true, force: true })
  await mkdir(source)
  run('tar', ['-xf', archive, '-C', source])
  return {
    async run(image, command, args, buildEnv = {}) {
      run('docker', [
        'run',
        '--rm',
        '--user',
        `${process.getuid()}:${process.getgid()}`,
        ...fixed,
        ...temporary(image),
        '-v',
        `${cache}:/cache:z`,
        '-v',
        `${source}:/source:Z`,
        ...(approved
          ? ['-v', `${approved}:/approved:ro,Z`, '-e', 'LOCAL_HELPER_ASSET_DIR=/approved']
          : []),
        ...settings(buildEnv),
        `16c-release-${image}`,
        command,
        ...args
      ])
    },
    list: (path) => readdir(join(source, path)),
    take: (path, destination) => copyFile(join(source, path), destination),
    async put(file, path) {
      await mkdir(dirname(join(source, path)), { recursive: true })
      await copyFile(file, join(source, path))
    },
    async close() {
      // The unpacked source stays in the job folder, as before.
    }
  }
}

/**
 * Windows host: containers work in Docker volumes. Folders shared from a Windows
 * drive are slow and carry no Linux permissions, which the packages must keep.
 */
async function volumeWorkspace({ run, capture, name, archive, approved }) {
  const volumes = {
    source: `16c-release-${name}-source`,
    approved: `16c-release-${name}-approved`,
    cache: cacheVolume
  }
  const box = `16c-release-${name}`
  const user = '1000:1000'
  const mounts = [
    '-v',
    `${volumes.source}:/source`,
    '-v',
    `${volumes.cache}:/cache`,
    ...(approved ? ['-v', `${volumes.approved}:/approved`] : [])
  ]
  const own = (...paths) =>
    run('docker', [
      'run',
      '--rm',
      '--user',
      '0:0',
      ...mounts,
      '16c-release-desktop',
      'chown',
      '-R',
      user,
      ...paths
    ])
  const remove = () => {
    for (const args of [
      ['rm', '--force', box],
      ['volume', 'rm', '--force', volumes.source, volumes.approved]
    ]) {
      try {
        capture('docker', args)
      } catch {
        // Nothing to remove. A real leftover makes the next "docker create" fail.
      }
    }
  }
  // An interrupted run can leave this job's own container and volumes behind.
  remove()
  try {
    // Never started: it only gives "docker cp" a way into the volumes.
    run('docker', ['create', '--name', box, ...mounts, '16c-release-desktop', 'true'])
    const input = openSync(archive, 'r')
    try {
      run('docker', ['cp', '-', `${box}:/source`], { stdio: [input, 'inherit', 'inherit'] })
    } finally {
      closeSync(input)
    }
    if (approved) run('docker', ['cp', `${approved}/.`, `${box}:/approved`])
    own('/source', '/cache', ...(approved ? ['/approved'] : []))
  } catch (error) {
    remove()
    throw error
  }
  const inside = (image, command, args, buildEnv = {}) => [
    'run',
    '--rm',
    '--user',
    user,
    ...fixed,
    ...temporary(image),
    ...mounts,
    ...(approved ? ['-e', 'LOCAL_HELPER_ASSET_DIR=/approved'] : []),
    ...settings(buildEnv),
    `16c-release-${image}`,
    command,
    ...args
  ]
  return {
    async run(image, command, args, buildEnv) {
      run('docker', inside(image, command, args, buildEnv))
    },
    list: async (path) =>
      capture('docker', inside('desktop', 'ls', ['-1', path]))
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    take: async (path, destination) => run('docker', ['cp', `${box}:/source/${path}`, destination]),
    async put(file, path) {
      run('docker', inside('desktop', 'mkdir', ['-p', dirname(path).replaceAll('\\', '/')]))
      run('docker', ['cp', file, `${box}:/source/${path}`])
      own(`/source/${path}`)
    },
    async close() {
      remove()
    }
  }
}

/** Unpacks the committed source where the Linux containers build it. */
export const linuxWorkspace = (options) =>
  process.platform === 'win32' ? volumeWorkspace(options) : folderWorkspace(options)
