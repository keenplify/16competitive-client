import { createHash, createPublicKey, verify } from 'node:crypto'

export interface HelperManifest {
  schemaVersion: 1
  version: string
  platform: 'win' | 'linux' | 'darwin'
  arch: 'x64' | 'arm64'
  fileName: string
  sha256: string
  sizeBytes: number
  cosmeticModule?: CosmeticModuleManifest
  nextClientModule?: NextClientModuleManifest
  nextClientForkModule?: NextClientForkModuleManifest
  xashSdk?: Record<
    'client_amd64.dll' | 'papamo_cosmetic_module.dll',
    { fileName: string; sizeBytes: number; sha256: string }
  >
}

export interface CosmeticModuleManifest {
  fileName:
    | 'papamo-cosmetic-module-linux-x86.so'
    | 'papamo-cosmetic-module-win-x86.dll'
    | 'libpapamo_xash_cosmetics.dylib'
  sha256: string
  sizeBytes: number
}

export interface NextClientModuleManifest {
  fileName: 'papamo-nextclient-client-mini-win-x86.dll'
  sha256: string
  sizeBytes: number
}

/** The bridge for the NextClient fork; it only fits the fork release it was built against. */
export interface NextClientForkModuleManifest {
  fileName: 'papamo-nextclient-fork-client-mini-win-x86.dll'
  sha256: string
  sizeBytes: number
  release: { tag: string; clientMiniSha256: string }
}

export interface SignedHelperRelease {
  manifest: string
  signature: string
}

/** Sign the exact UTF-8 manifest string, never a reserialized object. */
export function verifyHelperRelease(value: unknown, publicKeyPem: string): HelperManifest {
  if (!value || typeof value !== 'object') throw new Error('Missing signed helper manifest')
  const envelope = value as Partial<SignedHelperRelease>
  if (
    typeof envelope.manifest !== 'string' ||
    envelope.manifest.length > 4096 ||
    typeof envelope.signature !== 'string' ||
    !/^[A-Za-z0-9+/]{86}==$/.test(envelope.signature)
  )
    throw new Error('Invalid helper manifest envelope')
  const key = createPublicKey(publicKeyPem)
  if (
    key.asymmetricKeyType !== 'ed25519' ||
    !verify(
      null,
      Buffer.from(envelope.manifest, 'utf8'),
      key,
      Buffer.from(envelope.signature, 'base64')
    )
  )
    throw new Error('Helper manifest signature verification failed')
  const manifest = JSON.parse(envelope.manifest) as Partial<HelperManifest> | null
  const cosmetic = manifest?.cosmeticModule
  const nextClient = manifest?.nextClientModule
  const fork = manifest?.nextClientForkModule
  if (manifest?.xashSdk !== undefined) {
    const pair = manifest.xashSdk
    if (
      manifest.platform !== 'win' ||
      !pair ||
      Object.keys(pair).length !== 2 ||
      !(['client_amd64.dll', 'papamo_cosmetic_module.dll'] as const).every((name) => {
        const file = pair[name]
        return (
          file?.fileName === name &&
          Number.isSafeInteger(file.sizeBytes) &&
          file.sizeBytes > 0 &&
          file.sizeBytes <= 32 * 1024 * 1024 &&
          /^[a-f0-9]{64}$/.test(file.sha256)
        )
      })
    )
      throw new Error('Invalid Windows Xash SDK pair')
  }
  if (
    !manifest ||
    manifest.schemaVersion !== 1 ||
    typeof manifest.version !== 'string' ||
    !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(manifest.version) ||
    !['win', 'linux', 'darwin'].includes(manifest.platform ?? '') ||
    !['x64', 'arm64'].includes(manifest.arch ?? '') ||
    (manifest.platform === 'win' && manifest.arch !== 'x64') ||
    (manifest.platform === 'darwin' && manifest.arch !== 'arm64') ||
    manifest.fileName !==
      (manifest.platform === 'darwin'
        ? 'client_arm64.dylib'
        : `game-inspector-${manifest.platform}-${manifest.arch}${manifest.platform === 'win' ? '.exe' : ''}`) ||
    typeof manifest.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(manifest.sha256) ||
    typeof manifest.sizeBytes !== 'number' ||
    !Number.isSafeInteger(manifest.sizeBytes) ||
    manifest.sizeBytes < 1 ||
    manifest.sizeBytes > 32 * 1024 * 1024 ||
    !cosmetic ||
    cosmetic.fileName !==
      (manifest.platform === 'win'
        ? 'papamo-cosmetic-module-win-x86.dll'
        : manifest.platform === 'darwin'
          ? 'libpapamo_xash_cosmetics.dylib'
          : 'papamo-cosmetic-module-linux-x86.so') ||
    !/^[a-f0-9]{64}$/.test(cosmetic.sha256) ||
    !Number.isSafeInteger(cosmetic.sizeBytes) ||
    cosmetic.sizeBytes < 1 ||
    cosmetic.sizeBytes > 32 * 1024 * 1024 ||
    (nextClient !== undefined &&
      (manifest.platform !== 'win' ||
        nextClient.fileName !== 'papamo-nextclient-client-mini-win-x86.dll' ||
        !/^[a-f0-9]{64}$/.test(nextClient.sha256) ||
        !Number.isSafeInteger(nextClient.sizeBytes) ||
        nextClient.sizeBytes < 1 ||
        nextClient.sizeBytes > 32 * 1024 * 1024)) ||
    (fork !== undefined &&
      (manifest.platform !== 'win' ||
        fork.fileName !== 'papamo-nextclient-fork-client-mini-win-x86.dll' ||
        !/^[a-f0-9]{64}$/.test(fork.sha256) ||
        !Number.isSafeInteger(fork.sizeBytes) ||
        fork.sizeBytes < 1 ||
        fork.sizeBytes > 32 * 1024 * 1024 ||
        typeof fork.release?.tag !== 'string' ||
        typeof fork.release.clientMiniSha256 !== 'string' ||
        !/^[a-f0-9]{64}$/.test(fork.release.clientMiniSha256)))
  )
    throw new Error('Invalid helper manifest fields')
  return manifest as HelperManifest
}

export function verifyHelperBinary(bytes: Uint8Array, manifest: HelperManifest): void {
  if (
    bytes.byteLength !== manifest.sizeBytes ||
    createHash('sha256').update(bytes).digest('hex') !== manifest.sha256
  )
    throw new Error('Helper binary hash or size does not match its signed manifest')
}

export function verifyCosmeticModule(bytes: Uint8Array, manifest: HelperManifest): void {
  const cosmetic = manifest.cosmeticModule
  if (
    !cosmetic ||
    bytes.byteLength !== cosmetic.sizeBytes ||
    createHash('sha256').update(bytes).digest('hex') !== cosmetic.sha256
  )
    throw new Error('Cosmetic module hash or size does not match its signed manifest')
}

export function verifyNextClientModule(
  bytes: Uint8Array,
  manifest: HelperManifest,
  variant: 'official' | 'fork' = 'official'
): void {
  const module = variant === 'fork' ? manifest.nextClientForkModule : manifest.nextClientModule
  if (
    !module ||
    bytes.byteLength !== module.sizeBytes ||
    createHash('sha256').update(bytes).digest('hex') !== module.sha256
  )
    throw new Error('NextClient module hash or size does not match its signed manifest')
}
