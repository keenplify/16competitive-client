/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
const compile = (source) =>
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }
  }).outputText
const dependency =
  'data:text/javascript;base64,' +
  Buffer.from(
    compile(await readFile(new URL('../src/shared/partner-community.ts', import.meta.url), 'utf8'))
  ).toString('base64')
const source = compile(
  await readFile(new URL('../src/shared/partner-branding.ts', import.meta.url), 'utf8')
)
  .replace("'./partner-community'", JSON.stringify(dependency))
  .replace(
    "'./community-currency'",
    JSON.stringify(new URL('../src/shared/community-currency.ts', import.meta.url).href)
  )
const { parsePartnerBranding, parseCommunityShop } = await import(
  'data:text/javascript;base64,' + Buffer.from(source).toString('base64')
)

const origin = 'https://api.example.test'
const partnerId = '12345678-1234-1234-1234-123456789abc'
const branding = {
  partnerId,
  musicAudioRevision: 1,
  musicMufflePercent: 100,
  musicVolumePercent: 50,
  logoUrl: null,
  showPapamoGamesLogo: true,
  disableEmailCollection:false,
  hideNativeHelperSetup: false,
  hideGameDownloads: false,
  requireWebHelper: false,
  playWithBotsEnabled: true,
  unlockGameConfig: false,
  offerCs13Installer: false,
  customScoreboardEnabled: true,
  communityName: null,
  allowOtherCommunities: true,
  customSocialLinksEnabled: false,
  socialLinks: {},
  servers: [],
  loginBackgroundUrl: null,
  loginBackgroundKind: null,
  primaryColor: '#123456',
  secondaryColor: '#abcdef',
  tertiaryColor: '#AA55CC',
  backgroundKind: 'video',
  backgroundUrl: `${origin}/partners/branding/${partnerId}/asset?v=sha256`
}

test('audio settings validate percentages and revisions and support legacy responses', () => {
  const legacy = { ...branding }
  delete legacy.musicAudioRevision
  delete legacy.musicMufflePercent
  delete legacy.musicVolumePercent
  const parsed = parsePartnerBranding({ branding: legacy }, origin).branding
  assert.equal(parsed.musicAudioRevision, 1)
  assert.equal(parsed.musicMufflePercent, 100)
  assert.equal(parsed.musicVolumePercent, 50)
  for (const key of ['musicMufflePercent', 'musicVolumePercent']) {
    for (const value of [-1, 101, 1.5, '50', null])
      assert.throws(() => parsePartnerBranding({ branding: { ...branding, [key]: value } }, origin))
  }
  for (const value of [0, -1, 1.5, '2', null])
    assert.throws(() =>
      parsePartnerBranding({ branding: { ...branding, musicAudioRevision: value } }, origin)
    )
})

test('accepts a verified palette and same-origin media URL', () => {
  assert.deepEqual(parsePartnerBranding({ branding }, origin), {
    branding,
    currency: null,
    shop: null,
    vip: null
  })
  assert.deepEqual(parsePartnerBranding({ branding: null }, origin), {
    branding: null,
    currency: null,
    shop: null,
    vip: null
  })
})

test('rejects malformed colors and background relationships', () => {
  assert.throws(() =>
    parsePartnerBranding({ branding: { ...branding, primaryColor: 'red' } }, origin)
  )
  assert.throws(() =>
    parsePartnerBranding({ branding: { ...branding, backgroundKind: null } }, origin)
  )
  assert.throws(() =>
    parsePartnerBranding({ branding: { ...branding, partnerId: '../bad' } }, origin)
  )
})

test('rejects external, insecure, and unexpected media URLs', () => {
  for (const url of [
    `https://evil.example.test/partners/branding/${partnerId}/asset?v=sha256`,
    `http://api.example.test/partners/branding/${partnerId}/asset?v=sha256`,
    `${origin}/partners/branding/${partnerId}/other?v=sha256`,
    `${origin}/partners/branding/${partnerId}/asset?v=sha256&next=evil`,
    `${origin}/partners/branding/${partnerId}/asset`
  ]) {
    assert.throws(() =>
      parsePartnerBranding({ branding: { ...branding, backgroundUrl: url } }, origin)
    )
  }
})

test('validates partner logos and supports older branding responses', () => {
  const logoUrl = `${origin}/partners/branding/${partnerId}/logo?v=hash`
  assert.equal(
    parsePartnerBranding({ branding: { ...branding, logoUrl } }, origin).branding.logoUrl,
    logoUrl
  )
  const legacy = { ...branding }
  delete legacy.logoUrl
  assert.equal(parsePartnerBranding({ branding: legacy }, origin).branding.logoUrl, null)
  for (const bad of [
    42,
    `https://elsewhere.test/logo.png`,
    `${origin}/partners/branding/${partnerId}/asset?v=hash`,
    `${logoUrl}&next=evil`,
    `http://api.example.test/partners/branding/${partnerId}/logo?v=hash`
  ]) {
    assert.throws(() => parsePartnerBranding({ branding: { ...branding, logoUrl: bad } }, origin))
  }
})

test('validates Papamo Games logo visibility and defaults older responses to visible', () => {
  assert.equal(
    parsePartnerBranding({ branding: { ...branding, showPapamoGamesLogo: false } }, origin).branding
      .showPapamoGamesLogo,
    false
  )
  const legacy = { ...branding }
  delete legacy.showPapamoGamesLogo
  assert.equal(
    parsePartnerBranding({ branding: legacy }, origin).branding.showPapamoGamesLogo,
    true
  )
  for (const bad of ['false', 0, null, {}]) {
    assert.throws(() =>
      parsePartnerBranding({ branding: { ...branding, showPapamoGamesLogo: bad } }, origin)
    )
  }
})

test('setup dialog visibility defaults to false and rejects non-boolean flags', () => {
  const legacy = { ...branding }
  delete legacy.hideNativeHelperSetup
  assert.equal(
    parsePartnerBranding({ branding: legacy }, origin).branding.hideNativeHelperSetup,
    false
  )
  assert.equal(
    parsePartnerBranding({ branding: { ...branding, hideNativeHelperSetup: true } }, origin)
      .branding.hideNativeHelperSetup,
    true
  )
  for (const bad of ['true', 1, null, {}])
    assert.throws(() =>
      parsePartnerBranding({ branding: { ...branding, hideNativeHelperSetup: bad } }, origin)
    )
})

test('game download visibility defaults to false and rejects non-boolean flags', () => {
  const legacy = { ...branding }
  delete legacy.hideGameDownloads
  assert.equal(parsePartnerBranding({ branding: legacy }, origin).branding.hideGameDownloads, false)
  assert.equal(
    parsePartnerBranding({ branding: { ...branding, hideGameDownloads: true } }, origin).branding
      .hideGameDownloads,
    true
  )
  for (const bad of ['true', 1, null, {}])
    assert.throws(() =>
      parsePartnerBranding({ branding: { ...branding, hideGameDownloads: bad } }, origin)
    )
})

test('login backgrounds have an independent kind and approved endpoint', () => {
  const loginBackgroundUrl = `${origin}/partners/branding/${partnerId}/login-asset?v=hash`
  const separate = { ...branding, loginBackgroundUrl, loginBackgroundKind: 'image' }
  assert.deepEqual(parsePartnerBranding({ branding: separate }, origin), {
    branding: separate,
    currency: null,
    shop: null,
    vip: null
  })
  for (const bad of [
    branding.backgroundUrl,
    'https://evil.example/login.png',
    `${loginBackgroundUrl}&next=bad`
  ]) {
    assert.throws(() =>
      parsePartnerBranding({ branding: { ...separate, loginBackgroundUrl: bad } }, origin)
    )
  }
  assert.throws(() =>
    parsePartnerBranding({ branding: { ...separate, loginBackgroundKind: null } }, origin)
  )
  const legacy = { ...branding }
  delete legacy.loginBackgroundUrl
  delete legacy.loginBackgroundKind
  assert.equal(parsePartnerBranding({ branding: legacy }, origin).branding.loginBackgroundUrl, null)
})

test('validates community discovery preference and defaults older responses to enabled', () => {
  const legacy = { ...branding }
  delete legacy.allowOtherCommunities
  assert.equal(
    parsePartnerBranding({ branding: legacy }, origin).branding.allowOtherCommunities,
    true
  )
  assert.equal(
    parsePartnerBranding({ branding: { ...branding, allowOtherCommunities: false } }, origin)
      .branding.allowOtherCommunities,
    false
  )
  for (const bad of ['false', 0, null, {}]) {
    assert.throws(() =>
      parsePartnerBranding({ branding: { ...branding, allowOtherCommunities: bad } }, origin)
    )
  }
})

test('accepts community launcher styles, rejects invalid styles and supports older responses', () => {
  for (const launcherTheme of ['latest', 'vgui2']) {
    assert.equal(
      parsePartnerBranding({ branding: { ...branding, launcherTheme } }, origin).branding
        .launcherTheme,
      launcherTheme
    )
  }
  assert.equal(parsePartnerBranding({ branding }, origin).branding.launcherTheme, undefined)
  for (const launcherTheme of [null, 'community', 'unknown', 0, {}]) {
    assert.throws(() => parsePartnerBranding({ branding: { ...branding, launcherTheme } }, origin))
  }
})

test('installed branding validates download policy, shortcut names and hash-bound icon endpoints', () => {
  const hash = 'a'.repeat(64)
  const appIcon = {
    pngUrl: `${origin}/partners/branding/${partnerId}/app-icon?v=${hash}`,
    icoUrl: `${origin}/partners/branding/${partnerId}/app-icon.ico?v=${hash}`,
    smallUrl: `${origin}/partners/branding/${partnerId}/app-icon-192?v=${hash}`,
    pngSha256: hash,
    icoSha256: hash,
    smallSha256: hash
  }
  const value = { ...branding, appName: 'Partner App', desktopAppEnabled: false, appIcon }
  assert.equal(parsePartnerBranding({ branding: value }, origin).branding.appName, 'Partner App')
  assert.equal(parsePartnerBranding({ branding: value }, origin).branding.desktopAppEnabled, false)
  for (const appName of ['../Other', 'bad\nExec=evil', 'CON', 'name.'])
    assert.throws(() => parsePartnerBranding({ branding: { ...value, appName } }, origin))
  assert.throws(() =>
    parsePartnerBranding({ branding: { ...value, desktopAppEnabled: 'false' } }, origin)
  )
  assert.throws(() =>
    parsePartnerBranding(
      { branding: { ...value, appIcon: { ...appIcon, pngSha256: 'b'.repeat(64) } } },
      origin
    )
  )
  assert.throws(() =>
    parsePartnerBranding(
      { branding: { ...value, appIcon: { ...appIcon, icoUrl: 'https://evil.example/icon.ico' } } },
      origin
    )
  )
})

test('music accepts only the approved regional partner endpoint and keeps old responses compatible', () => {
  const musicUrl = `${origin}/partners/branding/${partnerId}/music?v=hash`
  assert.equal(
    parsePartnerBranding({ branding: { ...branding, musicUrl } }, origin).branding.musicUrl,
    musicUrl
  )
  assert.equal(parsePartnerBranding({ branding }, origin).branding.musicUrl, undefined)
  for (const musicUrl of [
    42,
    'https://evil.test/music.mp3',
    `${origin}/partners/branding/${partnerId}/asset?v=hash`,
    `${origin}/partners/branding/${partnerId}/music`,
    `${origin}/partners/branding/${partnerId}/music?v=hash&next=bad`
  ]) {
    assert.throws(() => parsePartnerBranding({ branding: { ...branding, musicUrl } }, origin))
  }
})

test('community chat visibility is validated and retained', () => {
  for (const hideCommunityChat of [true, false])
    assert.equal(
      parsePartnerBranding({ branding: { ...branding, hideCommunityChat } }, origin).branding
        .hideCommunityChat,
      hideCommunityChat
    )
  for (const hideCommunityChat of ['true', 1, null])
    assert.throws(() =>
      parsePartnerBranding({ branding: { ...branding, hideCommunityChat } }, origin)
    )
})

test('scoreboard preference accepts booleans and keeps old communities enabled', () => {
  const legacy = { ...branding }
  delete legacy.customScoreboardEnabled
  assert.equal(
    parsePartnerBranding({ branding: legacy }, origin).branding.customScoreboardEnabled,
    true
  )
  assert.equal(
    parsePartnerBranding({ branding: { ...branding, customScoreboardEnabled: false } }, origin)
      .branding.customScoreboardEnabled,
    false
  )
  for (const value of ['false', null, 0])
    assert.throws(() =>
      parsePartnerBranding({ branding: { ...branding, customScoreboardEnabled: value } }, origin)
    )
})

test('reads the member shop policy and rejects a malformed one', () => {
  assert.equal(parseCommunityShop(null), null)
  assert.deepEqual(parseCommunityShop({ pcashOnly: true, pointsPerPcash: 100, extra: 1 }), {
    pcashOnly: true,
    pointsPerPcash: 100,
    pointsDisabled: false,
    pointsMultiplier: 1
  })
  assert.equal(
    parseCommunityShop({ pcashOnly: false, pointsPerPcash: 100, pointsMultiplier: 3 })
      .pointsMultiplier,
    3
  )
  assert.throws(() => parseCommunityShop({ pcashOnly: false, pointsPerPcash: 100, pointsMultiplier: 0 }))
  assert.equal(
    parseCommunityShop({ pcashOnly: true, pointsPerPcash: 100, pointsDisabled: true }).pointsDisabled,
    true
  )
  assert.throws(() => parseCommunityShop({ pcashOnly: true, pointsPerPcash: 100, pointsDisabled: 1 }))
  assert.throws(() => parseCommunityShop({ pcashOnly: true, pointsPerPcash: 0 }))
  assert.throws(() => parseCommunityShop({ pcashOnly: 'yes', pointsPerPcash: 100 }))
})

test('the Web Helper requirement is off unless the community turns it on', () => {
  assert.equal(parsePartnerBranding({ branding }, origin).branding.requireWebHelper, false)
  assert.equal(
    parsePartnerBranding({ branding: { ...branding, requireWebHelper: true } }, origin)
      .branding.requireWebHelper,
    true
  )
  assert.throws(() =>
    parsePartnerBranding({ branding: { ...branding, requireWebHelper: 'yes' } }, origin)
  )
})

test('Play with Bots stays beside the search status unless the community moves it', () => {
  const parse = (value) => parsePartnerBranding({ branding: value }, origin).branding
  assert.equal(parse(branding).playWithBotsBesideCustom, undefined)
  assert.equal(
    parse({ ...branding, playWithBotsBesideCustom: false }).playWithBotsBesideCustom,
    undefined
  )
  assert.equal(
    parse({ ...branding, playWithBotsBesideCustom: true }).playWithBotsBesideCustom,
    true
  )
  assert.throws(() => parse({ ...branding, playWithBotsBesideCustom: 'yes' }))
  assert.throws(() => parse({ ...branding, playWithBotsBesideCustom: null }))
})

test('Play with Bots stays on unless the community turns it off', () => {
  const parse = (value) => parsePartnerBranding({ branding: value }, origin).branding
  assert.equal(parse(branding).playWithBotsEnabled, true)
  assert.equal(parse({ ...branding, playWithBotsEnabled: null }).playWithBotsEnabled, true)
  assert.equal(parse({ ...branding, playWithBotsEnabled: true }).playWithBotsEnabled, true)
  assert.equal(parse({ ...branding, playWithBotsEnabled: false }).playWithBotsEnabled, false)
  assert.throws(() => parse({ ...branding, playWithBotsEnabled: 'no' }))
  assert.throws(() => parse({ ...branding, playWithBotsEnabled: 0 }))
})
