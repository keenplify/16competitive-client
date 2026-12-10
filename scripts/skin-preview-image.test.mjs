import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  isSkinPreviewImageFields,
  skinPreviewRevision,
  withSkinPreviewImageUrl
} from '../src/shared/skins.ts'

const path = `media/16competitive/skin-previews/${'a'.repeat(64)}/card.png`
const character = {
  id: 'skin-1',
  weaponKey: 'player_ct',
  playerModelPath: 'models/16competitive/player_ct/abc/p.mdl',
  previewRotation: [0, 15, 0],
  previewHiddenTextures: []
}

test('character cards use a server image that matches the current preview', () => {
  const skin = {
    ...character,
    previewImagePath: path,
    previewImageRevision: skinPreviewRevision(character)
  }
  assert.equal(
    withSkinPreviewImageUrl(skin, 'https://sg.example/').previewImageUrl,
    `https://sg.example/fastdl/${path}`
  )
})

test('a changed model or rotation falls back to local rendering', () => {
  const revision = skinPreviewRevision(character)
  const rotated = {
    ...character,
    previewRotation: [0, 30, 0],
    previewImagePath: path,
    previewImageRevision: revision
  }
  assert.equal(withSkinPreviewImageUrl(rotated, 'https://sg.example').previewImageUrl, undefined)
  const swapped = {
    ...character,
    playerModelPath: 'models/other/p.mdl',
    previewImagePath: path,
    previewImageRevision: revision
  }
  assert.equal(withSkinPreviewImageUrl(swapped, 'https://sg.example').previewImageUrl, undefined)
})

test('weapons, missing images and foreign paths get no server image', () => {
  const revision = skinPreviewRevision(character)
  for (const skin of [
    { ...character, weaponKey: 'ak47', previewImagePath: path, previewImageRevision: revision },
    { ...character, previewImagePath: null, previewImageRevision: null },
    {
      ...character,
      previewImagePath: 'https://evil.example/x.png',
      previewImageRevision: revision
    },
    { ...character, previewImageUrl: 'https://evil.example/x.png' }
  ]) {
    assert.equal(withSkinPreviewImageUrl(skin, 'https://sg.example').previewImageUrl, undefined)
  }
})

test('validates the preview image fields from the API', () => {
  assert.equal(isSkinPreviewImageFields({}), true)
  assert.equal(
    isSkinPreviewImageFields({ previewImagePath: null, previewImageRevision: null }),
    true
  )
  assert.equal(
    isSkinPreviewImageFields({ previewImagePath: path, previewImageRevision: 'r' }),
    true
  )
  assert.equal(isSkinPreviewImageFields({ previewImagePath: '../card.png' }), false)
  assert.equal(isSkinPreviewImageFields({ previewImageRevision: 4 }), false)
})
