/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { chmod, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { localSigningCredentials } from './publish.mjs'
import { fileSymlinksAllowed } from '../test-symlinks.mjs'

const windows = process.platform === 'win32'
const icacls = (...args) => execFileSync('icacls.exe', args, { stdio: 'ignore' })
// S-1-1-0 is Everyone, under its name in any Windows language.
const expose = (path) => (windows ? icacls(path, '/grant', '*S-1-1-0:(R)') : chmod(path, 0o644))
const protect = (path) =>
  windows
    ? icacls(
        path,
        '/inheritance:r',
        '/grant:r',
        `${userInfo().username}:(F)`,
        '/remove',
        '*S-1-1-0'
      )
    : chmod(path, 0o600)

test('local signing rejects an unpinned key, exposed credential files and symlinks', async () => {
  const root = await mkdtemp(join(tmpdir(), 'local-signing-'))
  try {
    const keys = generateKeyPairSync('ed25519', {
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    })
    const keyPath = join(root, 'private.pem')
    const configPath = join(root, 'credentials.json')
    await writeFile(keyPath, keys.privateKey, { mode: 0o600 })
    await writeFile(
      configPath,
      JSON.stringify({
        privateKeyPath: keyPath,
        registryUrl: 'https://example.com',
        publisherToken: 'x'.repeat(32)
      }),
      { mode: 0o600 }
    )
    await protect(keyPath)
    await protect(configPath)
    await localSigningCredentials(keys.publicKey, configPath)
    const other = generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' })
    await assert.rejects(localSigningCredentials(other, configPath), /does not match/)
    await expose(keyPath)
    await assert.rejects(localSigningCredentials(keys.publicKey, configPath), /owner-only/)
    await protect(keyPath)
    await expose(configPath)
    await assert.rejects(localSigningCredentials(keys.publicKey, configPath), /insecure/)
    await protect(configPath)
    await localSigningCredentials(keys.publicKey, configPath)
    if (fileSymlinksAllowed) {
      const link = join(root, 'linked.json')
      await symlink(configPath, link)
      await assert.rejects(localSigningCredentials(keys.publicKey, link), /insecure/)
    }
    await writeFile(configPath, '{"publisherToken":"SECRET_MARKER" broken')
    await assert.rejects(
      localSigningCredentials(keys.publicKey, configPath),
      (error) => !error.message.includes('SECRET_MARKER')
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
