import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import releaseConfig from '../../../helper-release.json'
import {
  type HelperManifest,
  verifyHelperBinary,
  verifyHelperRelease
} from './helper-release-verifier'

import { resolveServiceApiUrl } from '../matchmaking-regions'
import { LOCAL_DEVELOPMENT } from '../config'

const approvals = new Map<string, number>()
export const APPROVAL_TIMEOUT_MS = 10_000
const APPROVAL_RETRY_DELAY_MS = 750
const APPROVAL_ATTEMPTS = 2

export class HelperApprovalConnectionError extends Error {
  constructor(
    cause: unknown,
    readonly apiOrigin: string
  ) {
    super('Could not connect to the helper approval service', { cause })
    this.name = 'HelperApprovalConnectionError'
  }
}

/** Local integrity check only: neither the helper nor this launcher is remote attestation. */
export async function verifyPackagedHelper(
  binary: string,
  apiUrl?: string,
  wine = false
): Promise<void> {
  // The Mac release is a game client and cosmetic library, never an inspector.
  if (process.platform === 'darwin') throw new Error('Mac does not have a game inspector')
  if (wine && process.platform !== 'linux') throw new Error('Wine helper requires Linux')
  const envelope: unknown = JSON.parse(
    await readFile(join(dirname(binary), 'manifest.json'), 'utf8')
  )
  const manifest = verifyHelperRelease(envelope, releaseConfig.publicKeyPem)
  if (
    manifest.version !== releaseConfig.version ||
    manifest.platform !== (wine || process.platform === 'win32' ? 'win' : process.platform) ||
    manifest.arch !== (wine ? 'x64' : process.arch)
  )
    throw new Error('Helper release does not match this launcher')
  verifyHelperBinary(await readFile(binary), manifest)
  // Development matchmaking uses loopback HTTP. Native artifacts still need
  // signed approval from the pinned HTTPS registry, including in the VM.
  const origin = new URL(
    apiUrl ??
      (LOCAL_DEVELOPMENT
        ? releaseConfig.registryUrl
        : await resolveServiceApiUrl().catch(() => releaseConfig.registryUrl))
  )
  try {
    await checkApproval(manifest, origin)
  } catch (error) {
    const registry = new URL(releaseConfig.registryUrl)
    if (
      apiUrl ||
      origin.origin === registry.origin ||
      !(error instanceof HelperApprovalConnectionError)
    )
      throw error
    await checkApproval(manifest, registry)
  }
}

async function checkApproval(manifest: HelperManifest, origin: URL): Promise<void> {
  if (origin.protocol !== 'https:' || origin.username || origin.password)
    throw new Error('Invalid helper registry')
  const key = `${origin.origin}/${manifest.version}/${manifest.platform}/${manifest.arch}`
  if (Date.now() >= (approvals.get(key) ?? 0)) {
    for (let attempt = 0; attempt < APPROVAL_ATTEMPTS; attempt++) {
      try {
        const response = await fetch(
          new URL(
            `/helper-releases/${manifest.version}/${manifest.platform}/${manifest.arch}`,
            origin
          ),
          { signal: AbortSignal.timeout(APPROVAL_TIMEOUT_MS), redirect: 'error', cache: 'no-store' }
        ).catch((error: unknown) => {
          throw new HelperApprovalConnectionError(error, origin.origin)
        })
        if ([502, 503, 504].includes(response.status)) {
          throw new HelperApprovalConnectionError(
            new Error(`Helper approval service temporarily unavailable (HTTP ${response.status})`),
            origin.origin
          )
        }
        if (!response.ok)
          throw new Error(
            `Helper release is not currently approved (${origin.origin}, HTTP ${response.status})`
          )
        const approved: unknown = await response.json()
        const approvedManifest = verifyHelperRelease(approved, releaseConfig.publicKeyPem)
        if (JSON.stringify(approvedManifest) !== JSON.stringify(manifest))
          throw new Error('Helper release differs from backend approval')
        approvals.set(key, Date.now() + 60_000)
        return
      } catch (error) {
        if (!(error instanceof HelperApprovalConnectionError) || attempt === APPROVAL_ATTEMPTS - 1)
          throw error
        await new Promise((resolve) => setTimeout(resolve, APPROVAL_RETRY_DELAY_MS))
      }
    }
  }
}
