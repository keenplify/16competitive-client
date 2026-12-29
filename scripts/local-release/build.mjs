/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { execFileSync } from 'node:child_process'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createArtifactManifest, expectedAssets, verifyArtifactManifest } from './artifacts.mjs'
import { releaseEnvironment } from './environment.mjs'
import { linuxWorkspace } from './linux-workspace.mjs'
import { localSigningCredentials } from './publish.mjs'
import { windowsBuilder } from './windows-builder.mjs'
import { createWorkFolder, removeWorkFolders } from './work-folder.mjs'
import { webHelperAssets, webHelperReleaseChanges } from '../web-helper-release.mjs'

const clientRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const recipes = join(clientRoot, 'scripts/local-release')
const state = join(homedir(), '.local/share/16competitive-build')
const images = ['helper-x64', 'helper-arm64', 'desktop']
// A Linux build host keeps its caches. A Windows host is somebody's own PC.
const keepsNothing = process.platform === 'win32'

const run = (cmd, args, options = {}) => {
  try {
    return execFileSync(cmd, args, {
      cwd: clientRoot,
      stdio: 'inherit',
      timeout: 7_200_000,
      ...options
    })
  } catch (error) {
    throw new Error(
      `${cmd} failed (${error.status ?? error.code ?? 'unknown'}); see the output above.`
    )
  }
}
const capture = (cmd, args, cwd = clientRoot) =>
  execFileSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 30_000
  }).trim()
const windows = windowsBuilder({ run, capture, state })

function prepareImages() {
  let engine
  try {
    engine = capture('docker', ['info', '--format', '{{.OSType}}'])
  } catch {
    throw new Error('Docker is not installed or not running; see docs/local-release.md.')
  }
  if (engine !== 'linux') throw new Error('Switch Docker to Linux containers and retry')
  for (const image of images) {
    try {
      capture('docker', ['image', 'inspect', `16c-release-${image}`])
    } catch {
      console.log(`Building the ${image} tool image...`)
      run('docker', [
        'build',
        '--platform',
        'linux/amd64',
        '-t',
        `16c-release-${image}`,
        '-f',
        join(recipes, `Dockerfile.${image}`),
        recipes
      ])
    }
  }
}

/**
 * Leaves nothing of a release on a Windows PC. After a failure, a finished build
 * that is not published yet stays for the retry.
 */
export async function cleanUpLocalRelease({ published = false } = {}) {
  if (!keepsNothing) return
  await removeWorkFolders()
  if (published) await rm(state, { recursive: true, force: true, maxRetries: 5 })
  const list = (...args) => capture('docker', args).split(/\s+/).filter(Boolean)
  const remove = (found, ...args) => {
    if (found.length) capture('docker', [...args, ...found])
  }
  try {
    remove(list('ps', '-aq', '--filter', 'name=^16c-release-'), 'rm', '--force')
    remove(list('volume', 'ls', '-q', '--filter', 'name=^16c-release-'), 'volume', 'rm', '--force')
    const built = list('images', '-q', '--filter', 'reference=16c-release-*')
    if (!built.length) return
    remove([...new Set(built)], 'image', 'rm', '--force')
    // The layers stay in the build cache until that is cleared as well.
    run('docker', ['builder', 'prune', '--all', '--force'], { stdio: 'ignore' })
  } catch (error) {
    console.error(`Docker still holds files of this release: ${error.message}`)
  }
}

export async function preflightLocalRelease() {
  await releaseEnvironment(clientRoot)
  const helper = JSON.parse(await readFile(join(clientRoot, 'helper-release.json'), 'utf8'))
  await localSigningCredentials(helper.publicKeyPem)
  if (!['linux', 'win32'].includes(process.platform) || process.arch !== 'x64')
    throw new Error('Local release requires a Linux or Windows x64 build host')
  capture('gh', ['auth', 'status', '--hostname', 'github.com'])
  await windows.preflight()
  if (keepsNothing) await removeWorkFolders()
  prepareImages()
}

export async function buildLocalRelease(...build) {
  const [kind, , , commit] = build
  if (!['helper', 'desktop'].includes(kind) || !/^[0-9a-f]{40}$/.test(commit))
    throw new Error('Invalid local build')
  if (!keepsNothing) return buildRelease(...build)
  const work = await createWorkFolder()
  try {
    return await buildRelease(...build, work)
  } catch (error) {
    // Half a build is of no use to a retry.
    await rm(join(state, 'jobs', `${kind}-${commit}`), { recursive: true, force: true })
    throw error
  } finally {
    await removeWorkFolders()
  }
}

async function buildRelease(kind, root, version, commit, work) {
  const kept = join(state, 'jobs', `${kind}-${commit}`)
  const job = work ?? kept
  const artifacts = join(kept, 'artifacts')
  const buildEnv = kind === 'desktop' ? await releaseEnvironment(root) : {}
  await mkdir(kept, { recursive: true })
  // Reuse only a complete, hash-verified build of the identical commit.
  try {
    const manifest = await verifyArtifactManifest(artifacts, kind, version, commit)
    if (JSON.stringify(manifest.buildEnvironment ?? {}) === JSON.stringify(buildEnv))
      return artifacts
  } catch {
    /* build a missing or invalid cache */
  }
  const archive = join(job, 'source.tar')
  // Both halves must get the committed bytes, whatever line endings this host prefers.
  run('git', ['-c', 'core.autocrlf=false', 'archive', '--format=tar', '-o', archive, commit], {
    cwd: root
  })
  await rm(artifacts, { recursive: true, force: true })
  await mkdir(artifacts)
  let buildWebHelper = false
  if (kind === 'desktop') {
    const changes = webHelperReleaseChanges(root, commit)
    buildWebHelper = changes.changed
    if (!buildWebHelper && changes.previousTag) {
      try {
        for (const name of webHelperAssets)
          run('gh', [
            'release',
            'download',
            changes.previousTag,
            '--repo',
            'keenplify/16competitive-client',
            '--pattern',
            name,
            '--dir',
            artifacts
          ])
        console.log(`Reusing web helper binaries from ${changes.previousTag}.`)
      } catch {
        buildWebHelper = true
        console.log('Previous web helper artifacts are unavailable; rebuilding.')
      }
    }
    if (buildWebHelper) console.log('Building changed web helper for this desktop release.')
  }
  const guest = await windows.prepare(kind, commit, work)
  await windows.send(guest, archive, join(recipes, 'windows-build.ps1'))
  let approved
  if (kind === 'desktop') {
    const envPath = join(job, 'build-environment.json')
    await writeFile(envPath, JSON.stringify(buildEnv), { mode: 0o600 })
    const helper = JSON.parse(capture('git', ['show', `${commit}:helper-release.json`], root))
    approved = join(job, 'approved-helper')
    await rm(approved, { recursive: true, force: true })
    await mkdir(approved)
    run('gh', [
      'release',
      'download',
      `v${helper.version}`,
      '--repo',
      helper.repository,
      '--dir',
      approved
    ])
    await windows.send(guest, envPath, approved)
  }
  const linux = await linuxWorkspace({
    run,
    capture,
    state,
    job,
    archive,
    approved,
    name: `${kind}-${commit.slice(0, 12)}`
  })
  try {
    if (kind === 'helper') await buildLinuxHelper(linux, artifacts)
    else await buildLinuxDesktop(linux, artifacts, version, buildEnv, buildWebHelper)
  } finally {
    await linux.close()
  }
  await windows.build(guest, kind, commit, buildWebHelper)
  await windows.collect(guest, artifacts)
  await createArtifactManifest(artifacts, kind, version, commit, buildEnv)
  await verifyArtifactManifest(artifacts, kind, version, commit)
  return artifacts
}

async function buildLinuxHelper(linux, artifacts) {
  const tests = 'target/match-handoff-tests'
  await linux.run('helper-x64', 'cmake', ['-S', 'nextclient/tests', '-B', tests])
  await linux.run('helper-x64', 'cmake', ['--build', tests])
  await linux.run('helper-x64', 'ctest', ['--test-dir', tests, '--output-on-failure'])
  await linux.run('helper-x64', 'cargo', ['test', '--locked'])
  await linux.run('helper-x64', 'cargo', ['test', '--locked', '-p', 'papamo-cosmetic-module'])
  for (const [image, target, arch] of [
    ['helper-x64', 'x86_64-unknown-linux-gnu', 'x64'],
    ['helper-arm64', 'aarch64-unknown-linux-gnu', 'arm64']
  ]) {
    await linux.run(image, 'cargo', [
      'build',
      '--locked',
      '--release',
      '--features',
      'cosmetic-probe',
      '--target',
      target
    ])
    await linux.take(
      `target/${target}/release/game-inspector`,
      join(artifacts, `game-inspector-linux-${arch}`)
    )
  }
  await linux.run('helper-x64', 'cargo', [
    'build',
    '--locked',
    '--release',
    '-p',
    'papamo-cosmetic-module',
    '--target',
    'i686-unknown-linux-gnu'
  ])
  await linux.take(
    'target/i686-unknown-linux-gnu/release/libpapamo_cosmetic_module.so',
    join(artifacts, 'papamo-cosmetic-module-linux-x86.so')
  )
}

async function buildLinuxDesktop(linux, artifacts, version, buildEnv, buildWebHelper) {
  const prepareHelper = (arch) =>
    linux.run(
      'desktop',
      'node',
      ['--experimental-strip-types', 'scripts/prepare-game-inspector.mjs', 'linux', arch],
      buildEnv
    )
  const webHelperBuild = [
    'build',
    '--manifest-path',
    'web-helper/Cargo.toml',
    '--release',
    '--locked'
  ]
  await linux.run('desktop', 'npm', ['ci'], buildEnv)
  if (buildWebHelper) {
    await prepareHelper('x64')
    await linux.run('helper-x64', 'cargo', [
      'test',
      '--manifest-path',
      'web-helper/Cargo.toml',
      '--locked'
    ])
    await linux.run('helper-x64', 'cargo', webHelperBuild)
    await linux.take(
      'web-helper/target/release/competitive16-web-helper',
      join(artifacts, 'competitive16-web-helper-linux')
    )
    await prepareHelper('arm64')
    await linux.run('helper-arm64', 'cargo', [
      ...webHelperBuild,
      '--target',
      'aarch64-unknown-linux-gnu'
    ])
    await linux.take(
      'web-helper/target/aarch64-unknown-linux-gnu/release/competitive16-web-helper',
      join(artifacts, 'competitive16-web-helper-linux-arm64')
    )
  }
  for (const asset of webHelperAssets.filter((name) => !name.endsWith('.exe')))
    await linux.put(join(artifacts, asset), `resources/session-binaries/${asset}`)
  for (const [command, unpacked, arch] of [
    ['build:linux', 'dist/linux-unpacked', []],
    ['build:linux:arm64', 'dist/linux-arm64-unpacked', ['arm64']]
  ]) {
    await linux.run('desktop', 'npm', ['run', command], buildEnv)
    await linux.run(
      'desktop',
      'node',
      ['scripts/package-helper-runtime.mjs', unpacked, 'dist', 'linux', ...arch],
      buildEnv
    )
    await linux.run(
      'desktop',
      'node',
      ['--experimental-strip-types', 'scripts/check-release-backend.mjs'],
      buildEnv
    )
    for (const name of await linux.list('dist'))
      if (expectedAssets('desktop', version).includes(name))
        await linux.take(`dist/${name}`, join(artifacts, name))
  }
}

export async function submitLocalRelease(repo, tag, directory) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^v[0-9.]+$/.test(tag))
    throw new Error('Invalid release identity')
  let release
  try {
    release = JSON.parse(
      capture('gh', ['release', 'view', tag, '--repo', repo, '--json', 'isDraft'])
    )
  } catch {
    /* create draft */
  }
  if (release && !release.isDraft) throw new Error('Refusing to overwrite published release assets')
  if (!release)
    run('gh', [
      'release',
      'create',
      tag,
      '--repo',
      repo,
      '--verify-tag',
      '--draft',
      '--title',
      tag,
      '--notes',
      'Locally built artifacts awaiting verified publication.'
    ])
  const names = await readdir(directory)
  run('gh', [
    'release',
    'upload',
    tag,
    '--repo',
    repo,
    '--clobber',
    ...names.map((name) => join(directory, name))
  ])
}
