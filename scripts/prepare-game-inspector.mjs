/* eslint-disable @typescript-eslint/explicit-function-return-type */
import { execFileSync } from 'node:child_process'
import { chmod, copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  verifyCosmeticModule,
  verifyNextClientModule,
  verifyHelperRelease,
  verifyHelperBinary
} from '../src/main/anticheat/helper-release-verifier.ts'

// Never truncate a helper/module mapped by a running Linux game. Rename keeps
// that process on its original inode; verification still gates the next launch.
async function installFile(source, destination) {
  const stage = await mkdtemp(join(dirname(destination), '.helper-install-'))
  try {
    const temporary = join(stage, 'asset')
    await copyFile(source, temporary)
    await rename(temporary, destination)
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const localAssets = process.env.LOCAL_HELPER_ASSET_DIR
const config = JSON.parse(await readFile(join(root, 'helper-release.json'), 'utf8'))
if (!config.publicKeyPem || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(config.version))
  throw new Error(
    'Configure helper-release.json with the pinned helper version and Ed25519 PUBLIC key. See docs/native-game-inspector.md.'
  )
const registry = new URL(config.registryUrl)
if (
  registry.protocol !== 'https:' ||
  registry.username ||
  registry.password ||
  registry.pathname !== '/' ||
  registry.search ||
  registry.hash
)
  throw new Error('Helper registry must be an HTTPS origin')
const repo = process.env.HELPER_REPOSITORY || config.repository
if (!repo || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo))
  throw new Error(
    'Set repository in helper-release.json (or HELPER_REPOSITORY) to owner/private-helper-repo.'
  )

try {
  if (!localAssets)
    execFileSync('gh', ['auth', 'status', '--hostname', 'github.com'], {
      stdio: 'pipe',
      shell: false
    })
} catch {
  throw new Error(
    'GitHub CLI authentication is required to download the private helper. Run gh auth login once, or provide GH_TOKEN with read access to the helper repository.'
  )
}
console.log(`Checking signed helper v${config.version} from ${repo}...`)

async function prepare(platform, arch, checkOnly, destinationOverride) {
  const mac = platform === 'darwin'
  const version = mac ? config.privateMacCosmeticsVersion : config.version
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version))
    throw new Error('Invalid pinned release version')
  if (!['win-x64', 'linux-x64', 'linux-arm64', 'darwin-arm64'].includes(`${platform}-${arch}`))
    throw new Error(`No approved helper target for ${platform}-${arch}`)
  const asset = mac
    ? 'client_arm64.dylib'
    : `game-inspector-${platform}-${arch}${platform === 'win' ? '.exe' : ''}`
  const cosmeticAsset = mac
    ? 'libpapamo_xash_cosmetics.dylib'
    : platform === 'win'
      ? 'papamo-cosmetic-module-win-x86.dll'
      : 'papamo-cosmetic-module-linux-x86.so'
  const nextClientAsset = 'papamo-nextclient-client-mini-win-x86.dll'
  // Present only in helper releases paired with a NextClient fork release.
  const forkAsset = 'papamo-nextclient-fork-client-mini-win-x86.dll'
  const temporary = await mkdtemp(join(tmpdir(), 'competitive-helper-'))
  try {
    const downloadArgs = [
      'release',
      'download',
      mac ? `mac-v${version}` : `v${version}`,
      '--repo',
      repo,
      '--pattern',
      asset,
      '--pattern',
      `${asset}.manifest.json`,
      '--pattern',
      cosmeticAsset,
      ...(platform === 'win' ? ['--pattern', nextClientAsset, '--pattern', forkAsset] : []),
      '--dir',
      temporary
    ]
    const maxDownloadAttempts = 3
    if (localAssets) {
      for (const name of [
        asset,
        `${asset}.manifest.json`,
        cosmeticAsset,
        ...(platform === 'win' ? [nextClientAsset] : [])
      ])
        await copyFile(join(localAssets, name), join(temporary, name))
      if (platform === 'win')
        await copyFile(join(localAssets, forkAsset), join(temporary, forkAsset)).catch((error) => {
          if (error.code !== 'ENOENT') throw error
        })
    } else
      for (let attempt = 1; ; attempt += 1) {
        try {
          execFileSync('gh', downloadArgs, { stdio: 'inherit', shell: false })
          break
        } catch (error) {
          if (attempt >= maxDownloadAttempts) throw error
          const delayMs = attempt * 1_500
          console.warn(
            `Helper download failed (attempt ${attempt}/${maxDownloadAttempts}); retrying in ${delayMs / 1_000}s...`
          )
          await new Promise((resolve) => setTimeout(resolve, delayMs))
        }
      }
    const envelope = JSON.parse(await readFile(join(temporary, `${asset}.manifest.json`), 'utf8'))
    const manifest = verifyHelperRelease(envelope, config.publicKeyPem)
    if (manifest.version !== version || manifest.platform !== platform || manifest.arch !== arch)
      throw new Error('Helper release does not match the pinned version and target')
    verifyHelperBinary(await readFile(join(temporary, asset)), manifest)
    verifyCosmeticModule(await readFile(join(temporary, cosmeticAsset)), manifest)
    if (platform === 'win')
      verifyNextClientModule(await readFile(join(temporary, nextClientAsset)), manifest)
    if (manifest.nextClientForkModule)
      verifyNextClientModule(await readFile(join(temporary, forkAsset)), manifest, 'fork')
    const response = await fetch(
      new URL(`/helper-releases/${version}/${platform}/${arch}`, registry),
      {
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
        cache: 'no-store'
      }
    )
    if (!response.ok) throw new Error(`Helper is not approved by backend (HTTP ${response.status})`)
    const approved = await response.json()
    verifyHelperRelease(approved, config.publicKeyPem)
    if (approved.manifest !== envelope.manifest || approved.signature !== envelope.signature)
      throw new Error('Backend approval differs from the downloaded signed release')
    if (!checkOnly) {
      const destination =
        destinationOverride ??
        join(root, 'resources', 'native', `${mac ? 'mac' : platform}-${arch}`)
      await mkdir(destination, { recursive: true })
      if (mac) {
        // Signing the Electron bundle must preserve the separately approved Mach-O bytes.
        for (const name of [asset, cosmeticAsset])
          await writeFile(
            join(destination, name + '.gz'),
            gzipSync(await readFile(join(temporary, name)))
          )
        await writeFile(join(destination, 'manifest.json'), JSON.stringify(envelope) + '\n')
        return
      }
      const binary = join(destination, platform === 'win' ? 'game-inspector.exe' : 'game-inspector')
      await installFile(join(temporary, asset), binary)
      await writeFile(join(destination, 'manifest.json'), JSON.stringify(envelope) + '\n')
      await installFile(join(temporary, cosmeticAsset), join(destination, cosmeticAsset))
      if (platform === 'win')
        await installFile(join(temporary, nextClientAsset), join(destination, nextClientAsset))
      if (manifest.nextClientForkModule)
        await installFile(join(temporary, forkAsset), join(destination, forkAsset))
      else await rm(join(destination, forkAsset), { force: true })
      if (platform === 'linux') await chmod(join(destination, cosmeticAsset), 0o755)
      if (platform !== 'win') await chmod(binary, 0o755)
    }
    console.log(`Verified approved helper ${config.version} (${platform}-${arch}).`)
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

if (process.argv[2] === '--check-all') {
  for (const [platform, arch] of [
    ['win', 'x64'],
    ['linux', 'x64'],
    ['linux', 'arm64']
  ])
    await prepare(platform, arch, true)
} else {
  const platform = process.argv[2] || (process.platform === 'win32' ? 'win' : process.platform)
  const arch = process.argv[3] || process.arch
  await prepare(platform, arch, false)
  if (platform === 'linux')
    await prepare(
      'win',
      'x64',
      false,
      join(root, 'resources', 'native', `${platform}-${arch}`, 'wine')
    )
}
