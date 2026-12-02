import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  nextClientRegistryKeys,
  nextClientRegistryValue
} from '../src/main/game/nextclient-installer-source.ts'

test('finds the install record and custom installation location', () => {
  const key =
    'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\NextClient_is1'
  const output = `${key}\r\n    DisplayName    REG_SZ    CS 1.6 NextClient\r\n`
  assert.deepEqual(nextClientRegistryKeys(output), [key])
  assert.equal(
    nextClientRegistryValue(
      '    InstallLocation    REG_SZ    D:\\Games\\Counter-Strike NextClient\r\n',
      'InstallLocation'
    ),
    'D:\\Games\\Counter-Strike NextClient'
  )
})
