import assert from 'node:assert/strict'
import test from 'node:test'

test('a top-up refusal is translated and offers the Top up button', async () => {
  const { topUpRequiredText, customRoomErrorOffersTopUp } = await import(
    '../src/renderer/src/features/matchmaking/custom-room-top-up.ts'
  )
  const { roomSettingsTranslations } = await import(
    '../src/renderer/src/features/i18n/room-settings-translations.ts'
  )
  const lookup = (language) => (key, params = {}) =>
    Object.entries(params).reduce(
      (out, [name, value]) => out.split(`{{${name}}}`).join(value),
      roomSettingsTranslations[language][key]
    )
  const refusal = 'Top up at least PHP 30.00 to play custom games in your community'
  for (const language of ['en', 'ru', 'tl', 'th', 'id', 'hi', 'pt', 'ja', 'es']) {
    const text = topUpRequiredText(refusal, language, lookup(language))
    assert.ok(text && !text.includes('{{'), language)
    assert.match(text, /30/)
    assert.equal(customRoomErrorOffersTopUp(text, lookup(language)), true, language)
  }
  assert.equal(topUpRequiredText('You cannot join this room', 'en', lookup('en')), null)
  assert.equal(customRoomErrorOffersTopUp('You cannot join this room', lookup('en')), false)
  assert.equal(customRoomErrorOffersTopUp(null, lookup('en')), false)
})
