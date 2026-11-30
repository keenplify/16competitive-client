// Packaging accepts only a signed, backend-approved helper release.
module.exports = async function beforePack(context) {
  // Apple Silicon uses the verified Xash runtime and backend-authorized game tickets.
  const { execFileSync } = await import('node:child_process')
  const { join } = await import('node:path')
  const arch = { 0: 'ia32', 1: 'x64', 2: 'armv7l', 3: 'arm64', 4: 'universal' }[context.arch]
  const platform = { win32: 'win', linux: 'linux', darwin: 'mac' }[context.electronPlatformName]
  if (platform === 'mac') {
    const { existsSync, readdirSync, readFileSync } = await import('node:fs')
    const macCosmeticsVersion =
      process.env.MAC_OWNER_COSMETICS === '1' &&
      JSON.parse(readFileSync(join(__dirname, '..', 'helper-release.json'), 'utf8')).privateMacCosmeticsVersion
    const directory = join(__dirname, '..', 'resources/native/mac-arm64')
    const allowed = ['manifest.json', 'client_arm64.dylib.gz', 'libpapamo_xash_cosmetics.dylib.gz']
    if (
      existsSync(directory) &&
      readdirSync(directory).some((name) => !macCosmeticsVersion || !allowed.includes(name))
    )
      throw new Error('Unexpected Mac cosmetic files in package staging')
    if (!macCosmeticsVersion) return
    if (!Array.isArray(context.targets) || context.targets.some((target) => target.name !== 'dir'))
      throw new Error('The private Mac cosmetic build is available as a local app directory only')
    execFileSync(
      process.execPath,
      ['--experimental-strip-types', join(__dirname, 'prepare-game-inspector.mjs'), 'darwin', arch],
      { stdio: 'inherit' }
    )
    return
  }
  execFileSync(
    process.execPath,
    ['--experimental-strip-types', join(__dirname, 'prepare-game-inspector.mjs'), platform, arch],
    {
      stdio: 'inherit',
      shell: false
    }
  )
  const { stageSessionHelper } = await import('./stage-session-helper.mjs')
  await stageSessionHelper(join(__dirname, '..'), platform, arch)
}
