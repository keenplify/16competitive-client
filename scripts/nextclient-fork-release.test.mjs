/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseForkRelease } from '../src/main/game/nextclient-fork-release.ts'

const tag = '2.6.0-16c.1'
const base = `https://github.com/keenplify/pNextClient/releases/download/${tag}/`
const listing = (overrides = {}) => ({
  tag_name: tag,
  draft: false,
  prerelease: false,
  assets: [
    {
      name: `NextClient-${tag}.zip`,
      size: 2000,
      browser_download_url: `${base}NextClient-${tag}.zip`
    },
    {
      name: `NextClient-${tag}.release.json`,
      size: 400,
      browser_download_url: `${base}NextClient-${tag}.release.json`
    }
  ],
  ...overrides
})
const description = (overrides = {}) => ({
  schemaVersion: 1,
  repository: 'keenplify/pNextClient',
  tag,
  commit: 'c'.repeat(40),
  archiveName: `NextClient-${tag}.zip`,
  archiveSha256: 'a'.repeat(64),
  archiveSizeBytes: 2000,
  clientMiniSha256: 'b'.repeat(64),
  ...overrides
})

test('reads a published release and its pinned archive', async () => {
  const asked = []
  const release = await parseForkRelease(listing(), async (url) => {
    asked.push(url)
    return description()
  })
  assert.deepEqual(asked, [`${base}NextClient-${tag}.release.json`])
  assert.deepEqual(release, {
    tag,
    commit: 'c'.repeat(40),
    archiveUrl: `${base}NextClient-${tag}.zip`,
    archiveSha256: 'a'.repeat(64),
    archiveSizeBytes: 2000,
    clientMiniSha256: 'b'.repeat(64),
    linux: null
  })
})

test('treats drafts, prereleases and releases without assets as nothing to install', async () => {
  const never = async () => assert.fail('description must not be fetched')
  for (const value of [
    null,
    listing({ draft: true }),
    listing({ prerelease: true }),
    listing({ assets: [] }),
    listing({ tag_name: '../evil' }),
    listing({ assets: listing().assets.slice(0, 1) })
  ])
    assert.equal(await parseForkRelease(value, never), null)
})

test('rejects assets hosted elsewhere and descriptions for another release', async () => {
  const elsewhere = listing()
  elsewhere.assets[0].browser_download_url = 'https://example.test/NextClient.zip'
  assert.equal(await parseForkRelease(elsewhere, async () => description()), null)
  for (const wrong of [
    { repository: 'someone/else' },
    { tag: '2.6.0-16c.2' },
    { archiveSizeBytes: 1999 },
    { archiveSha256: 'xyz' },
    { clientMiniSha256: undefined },
    { schemaVersion: 2 }
  ])
    await assert.rejects(
      parseForkRelease(listing(), async () => description(wrong)),
      /Invalid NextClient release/
    )
})

test('offers the Linux build only with a GitHub digest and checks the Windows digest', async () => {
  const withLinux = (digest) => {
    const value = listing()
    value.assets.push({
      name: `NextClient-${tag}-linux.tar.gz`,
      size: 3000,
      digest,
      browser_download_url: `${base}NextClient-${tag}-linux.tar.gz`
    })
    return value
  }
  const release = await parseForkRelease(withLinux('sha256:' + 'd'.repeat(64)), async () =>
    description()
  )
  assert.deepEqual(release.linux, {
    archiveUrl: `${base}NextClient-${tag}-linux.tar.gz`,
    archiveSha256: 'd'.repeat(64),
    archiveSizeBytes: 3000
  })
  assert.equal(
    (await parseForkRelease(withLinux(undefined), async () => description())).linux,
    null
  )
  const mismatched = listing()
  mismatched.assets[0].digest = 'sha256:' + 'e'.repeat(64)
  await assert.rejects(
    parseForkRelease(mismatched, async () => description()),
    /Invalid NextClient release/
  )
})
