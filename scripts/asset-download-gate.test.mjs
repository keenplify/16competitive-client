/* eslint-disable @typescript-eslint/explicit-function-return-type */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  blockForAssetDownload,
  useAssetDownloadGate
} from '../src/renderer/src/features/skins/asset-download-gate.ts'

const progress = (status, completedFiles = 0, totalFiles = 0) => ({
  status,
  completedFiles,
  totalFiles
})

test('starting a game is blocked only while assets are downloading', () => {
  const gate = () => useAssetDownloadGate.getState()
  // Nothing reported yet, finished, idle and failed downloads never block.
  assert.equal(blockForAssetDownload(), false)
  for (const status of ['idle', 'ready', 'error']) {
    gate().setProgress(progress(status))
    assert.equal(blockForAssetDownload(), false)
    assert.equal(gate().waiting, false)
  }

  gate().setProgress(progress('syncing', 2, 10))
  assert.equal(gate().waiting, false)
  assert.equal(blockForAssetDownload(), true)
  assert.equal(gate().waiting, true)

  // Progress keeps the dialog open; closing it does not lift the block.
  gate().setProgress(progress('syncing', 5, 10))
  assert.equal(gate().waiting, true)
  gate().dismiss()
  assert.equal(gate().waiting, false)
  assert.equal(blockForAssetDownload(), true)

  // The dialog closes by itself when the download ends, either way.
  gate().setProgress(progress('ready', 10, 10))
  assert.equal(gate().waiting, false)
  assert.equal(blockForAssetDownload(), false)
  gate().setProgress(progress('syncing'))
  assert.equal(blockForAssetDownload(), true)
  gate().setProgress(progress('error', 3, 10))
  assert.equal(gate().waiting, false)
  assert.equal(blockForAssetDownload(), false)
})
