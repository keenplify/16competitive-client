import { matchNotificationCopy } from '../src/shared/match-notification-copy.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { webHelperTranslations } from '../src/renderer/src/features/i18n/web-helper-translations.ts'
import {
  allowedHelperApiOrigin,
  allowedHelperWebOrigin,
  parseWebHelperCheckLink,
  parseWebHelperLink,
  parseLiveGameLink,
  webHelperCheckUrl,
  webHelperLaunchUrl
} from '../src/shared/web-helper-link.ts'

const handoff = 'a'.repeat(43)
const matchId = '426aaf31-e665-4cee-8bd5-56475ea5db38'
const apiOrigin = 'https://euw.16competitive.papamo.dev'

test('helper version labels use the app interpolation syntax in every language', () => {
  for (const [language, copy] of Object.entries(webHelperTranslations)) {
    for (const key of ['webHelper.installedVersion', 'webHelper.latestVersion']) {
      assert.ok(copy[key].includes('{{version}}'), `${language}: ${key}`)
      assert.equal(copy[key].split('{{version}}').join('2026.1028.8').includes('{version}'), false)
    }
  }
})

test('live game links resolve an action and game ID only on a platform API', () => {
  const link = 'competitive16-play://live/' + matchId + '/spectate?api=' + apiOrigin
  assert.deepEqual(parseLiveGameLink(link), { id: matchId, action: 'spectate', apiOrigin })
  for (const invalid of [link + '&port=27015', link.replace('spectate', 'roster'), link + '.invalid']) {
    assert.equal(parseLiveGameLink(invalid), null)
  }
})

test('every ready-check language uses the configured partner name literally', () => {
  for (const language of ['en','ru','tl','th','id','hi','pt','ja','es','tl-PH']) {
    const plain = matchNotificationCopy(language)
    const partner = matchNotificationCopy(language, 'OlagueR.GeyminG')
    assert.equal(partner.body, plain.body.replace('1.6 Competitive', 'OlagueR.GeyminG'))
    assert.ok(partner.body.includes('OlagueR.GeyminG'))
  }
})

test('desktop web links carry only bounded handoff, match and regional API fields', () => {
  assert.deepEqual(parseWebHelperCheckLink(webHelperCheckUrl({ apiOrigin, handoff })), {
    apiOrigin,
    handoff
  })
  assert.deepEqual(parseWebHelperLink(webHelperLaunchUrl({ apiOrigin, handoff, matchId })), {
    apiOrigin,
    handoff,
    matchId
  })
  assert.equal(
    parseWebHelperLink(webHelperLaunchUrl({ apiOrigin, handoff, matchId }) + '&password=secret'),
    null
  )
  assert.throws(() =>
    webHelperCheckUrl({ apiOrigin: 'https://euw.16competitive.papamo.dev.evil.test', handoff })
  )
})

test('PH browser creates setup and match links on both HTTPS ports', () => {
  for (const origin of [
    'https://16competitive.olaguergeyming.com',
    'https://16competitive.olaguergeyming.com:2280',
    'https://ph.16competitive.papamo.dev'
  ]) {
    const setup = {
      apiOrigin: origin,
      handoff,
      localSettings: { origin, port: 55001, token: 'b'.repeat(64) }
    }
    const protocol = 'competitive16-helper'
    assert.deepEqual(
      parseWebHelperCheckLink(webHelperCheckUrl(setup, false, protocol), false, protocol),
      setup
    )
    const join = { apiOrigin: origin, handoff, matchId }
    assert.deepEqual(parseWebHelperLink(webHelperLaunchUrl(join)), join)
    assert.equal(new URL(webHelperLaunchUrl(join, false, protocol)).searchParams.get('api'), origin)
  }
  assert.equal(allowedHelperApiOrigin('https://16competitive.olaguergeyming.com:2281'), null)
})

test('partner browser origin is accepted without trusting it as an API destination', () => {
  const origin = 'https://counterstrike.olaguergeyming.com'
  const localSettings = { origin, port: 55001, token: 'b'.repeat(64) }
  const input = { apiOrigin, handoff, localSettings }
  const link = webHelperCheckUrl(input, false, 'competitive16-helper')
  assert.deepEqual(parseWebHelperCheckLink(link, false, 'competitive16-helper'), input)
  assert.equal(allowedHelperApiOrigin(origin), null)
  for (const bad of [
    origin + '.evil.test',
    origin + '/path',
    origin + '?x=1',
    'http://counterstrike.olaguergeyming.com',
    'https://evil.test'
  ]) {
    assert.equal(allowedHelperWebOrigin(bad), null)
  }
})


test('standalone Mac joins use their own protocol and enforce the same admission link restrictions', () => {
  const protocol = 'competitive16-helper'
  const details = { apiOrigin, matchId, handoff }
  const url = webHelperLaunchUrl(details, false, protocol)
  assert.deepEqual(parseWebHelperLink(url, false, protocol), details)
  assert.equal(parseWebHelperLink(url), null)
  assert.equal(parseWebHelperLink(url + '&command=quit', false, protocol), null)
  assert.equal(parseWebHelperLink(url.replace('papamo.dev', 'invalid.test'), false, protocol), null)
})

test('standalone Mac joins carry distinct, validated push-to-talk keys', () => {
  const link = { apiOrigin, matchId, handoff, voicePttKeys: ['MOUSE4', 'F2'] }
  const protocol = 'competitive16-helper'
  const url = webHelperLaunchUrl(link, false, protocol)
  assert.deepEqual(parseWebHelperLink(url, false, protocol), link)
  assert.equal(parseWebHelperLink(url + '&ptt=K,V', false, protocol), null)
  for (const ptt of ['K,k', 'K,V,X', 'K,quit', 'K,']) {
    const invalid = new URL(url)
    invalid.searchParams.set('ptt', ptt)
    assert.equal(parseWebHelperLink(invalid.href, false, protocol), null)
  }
  assert.throws(() => webHelperLaunchUrl(link))
})

test('standalone scoreboard overrides preserve off, on, and the inherited default', () => {
  const protocol = 'competitive16-helper'
  const base = { apiOrigin, matchId, handoff }
  for (const customScoreboardEnabled of [false, true]) {
    const input = { ...base, customScoreboardEnabled }
    const url = webHelperLaunchUrl(input, false, protocol)
    assert.deepEqual(parseWebHelperLink(url, false, protocol), input)
    assert.equal(parseWebHelperLink(url + '&scoreboard=0', false, protocol), null)
    assert.throws(() => webHelperLaunchUrl(input))
  }
  const url = webHelperLaunchUrl(base, false, protocol)
  assert.deepEqual(parseWebHelperLink(url, false, protocol), base)
  assert.equal(parseWebHelperLink(url + '&scoreboard=other', false, protocol), null)
})
