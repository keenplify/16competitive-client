import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { PNEXTCLIENT_DOWNLOAD_URL } from '../src/shared/game-downloads.ts'
import { webGameDownloadTranslations } from '../src/renderer/src/features/i18n/web-game-download-translations.ts'

test('the browser download is the setup wizard of the pNextClient fork', () => {
  assert.equal(
    PNEXTCLIENT_DOWNLOAD_URL,
    'https://github.com/keenplify/pNextClient/releases/latest/download/CounterStrike-pNextClient-Setup.exe'
  )
})

test('every language names pNextClient and none calls the download official', () => {
  const official = /official|официальн|opisyal|ทางการ|resmi|oficial|公式|आधिकारिक/i
  const keys = Object.keys(webGameDownloadTranslations.en)
  for (const [language, catalog] of Object.entries(webGameDownloadTranslations)) {
    assert.deepEqual(Object.keys(catalog), keys, language)
    for (const [key, text] of Object.entries(catalog)) {
      assert.doesNotMatch(text, official, `${language} ${key}`)
      assert.doesNotMatch(text, /(?<!p)NextClient/, `${language} ${key}`)
      if (key !== 'web.nextClientCancel') assert.match(text, /pNextClient/, `${language} ${key}`)
    }
  }
})

test('the settings section is titled pNextClient', async () => {
  const source = await readFile(
    new URL('../src/renderer/src/features/settings/WebNextClientDownload.tsx', import.meta.url),
    'utf8'
  )
  assert.match(source, />pNextClient<\/h3>/)
})
