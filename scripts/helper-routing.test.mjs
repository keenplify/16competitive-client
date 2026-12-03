/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import ts from 'typescript'

async function harness(localDevelopment = false) {
  const calls = []
  let response = 'approved'
  const manifest = { version: '0.1.42', platform: 'linux', arch: 'x64' }
  const source = ts.transpileModule(
    await readFile(new URL('../src/main/anticheat/helper-integrity.ts', import.meta.url), 'utf8'),
    {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
    }
  ).outputText
  const context = vm.createContext({
    URL,
    AbortSignal,
    Date,
    setTimeout: (callback) => callback(),
    process: { platform: 'linux', arch: 'x64' },
    fetch: async (url, options) => {
      calls.push({ url: String(url), options })
      const current = Array.isArray(response) ? response.shift() : response
      if (current === 'offline') throw new Error('unreachable')
      if (current === 'timeout')
        throw Object.assign(new Error('The operation was aborted due to timeout'), {
          name: 'TimeoutError'
        })
      return {
        ok: current !== 'revoked' && typeof current !== 'number',
        status: typeof current === 'number' ? current : current === 'revoked' ? 404 : 200,
        json: async () => (current === 'mismatch' ? { ...manifest, sha256: 'different' } : manifest)
      }
    }
  })
  const dependencies = {
    'node:fs/promises': { readFile: async () => JSON.stringify(manifest) },
    'node:path': { dirname: () => '/helper', join: (...parts) => parts.join('/') },
    '../../../helper-release.json': {
      default: {
        version: manifest.version,
        publicKeyPem: 'fixture',
        registryUrl: 'https://signed.example'
      }
    },
    './helper-release-verifier': {
      verifyHelperRelease: (envelope) => envelope,
      verifyHelperBinary: () => {}
    },
    '../matchmaking-regions': { resolveServiceApiUrl: async () => 'https://preferred.example' },
    '../config': { LOCAL_DEVELOPMENT: localDevelopment }
  }
  const module = new vm.SourceTextModule(source, { context })
  await module.link((name) => {
    const exports = dependencies[name]
    assert.ok(exports, name)
    return new vm.SyntheticModule(
      Object.keys(exports),
      function () {
        for (const [key, value] of Object.entries(exports)) this.setExport(key, value)
      },
      { context }
    )
  })
  await module.evaluate()
  return {
    calls,
    verify: module.namespace.verifyPackagedHelper,
    setResponse: (value) => {
      response = value
    }
  }
}

test('local development keeps native approval on the pinned HTTPS registry', async () => {
  const h = await harness(true)
  await h.verify('/helper/binary')
  assert.equal(h.calls[0].url, 'https://signed.example/helper-releases/0.1.42/linux/x64')
  await assert.rejects(
    h.verify('/helper/binary', 'http://127.0.0.1:3000'),
    /Invalid helper registry/
  )
  h.setResponse('mismatch')
  await assert.rejects(h.verify('/helper/binary', 'https://other.example'), /differs/)
})

test('approval uses preferred region before login and scopes its cache to match origin', async () => {
  const h = await harness()
  await h.verify('/helper/binary')
  await h.verify('/helper/binary')
  assert.equal(h.calls.length, 1)
  assert.equal(h.calls[0].url, 'https://preferred.example/helper-releases/0.1.42/linux/x64')
  await h.verify('/helper/binary', 'https://match.example')
  assert.equal(h.calls.length, 2)
  assert.equal(h.calls[1].options.redirect, 'error')
  assert.equal(h.calls[1].options.cache, 'no-store')
  await assert.rejects(
    h.verify('/helper/binary', 'https://user:password@match.example'),
    /Invalid helper registry/
  )
  await assert.rejects(
    h.verify('/helper/binary', 'http://match.example'),
    /Invalid helper registry/
  )
})

test('explicit rejection and mismatched approval cannot fall back to another node', async () => {
  for (const response of ['revoked', 'mismatch']) {
    const h = await harness()
    h.setResponse(response)
    await assert.rejects(
      h.verify('/helper/binary', 'https://match.example'),
      /not currently approved|differs/
    )
    assert.equal(h.calls.length, 1)
  }
})

test('connection failure identifies the regional endpoint and is not cached as approved', async () => {
  const h = await harness()
  h.setResponse('offline')
  await assert.rejects(
    h.verify('/helper/binary'),
    (error) =>
      error.name === 'HelperApprovalConnectionError' && error.apiOrigin === 'https://signed.example'
  )
  h.setResponse('approved')
  await h.verify('/helper/binary')
  assert.equal(h.calls.length, 5)
})

test('startup verifies against the signed registry when regional approval is unreachable', async () => {
  const h = await harness()
  h.setResponse(['offline', 'offline', 'approved'])
  await h.verify('/helper/binary')
  assert.equal(new URL(h.calls.at(-1).url).origin, 'https://signed.example')
})

test('temporary timeout or gateway failure retries the same approval service', async () => {
  for (const first of ['timeout', 503]) {
    const h = await harness()
    h.setResponse([first, 'approved'])
    await h.verify('/helper/binary')
    assert.equal(h.calls.length, 2)
    assert.equal(h.calls[0].url, h.calls[1].url)
  }
})

test('only temporary gateway/service errors are retryable, never authorization rejections', async () => {
  for (const status of [502, 503, 504, 401, 403, 404, 500]) {
    const h = await harness()
    h.setResponse(status)
    await assert.rejects(h.verify('/helper/binary'), (error) =>
      [502, 503, 504].includes(status)
        ? error.name === 'HelperApprovalConnectionError'
        : error.name !== 'HelperApprovalConnectionError'
    )
    h.setResponse('approved')
    await h.verify('/helper/binary')
    assert.equal(
      h.calls.length,
      [502, 503, 504].includes(status) ? 5 : 2,
      'service errors never count as cached approval'
    )
  }
})
