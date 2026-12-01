import { shell } from 'electron'
import { spawn } from 'node:child_process'
import { dirname } from 'node:path'
import { lookup } from 'node:dns/promises'
import { isPublicIPv4 } from '../../shared/partner-community'
import { classifyCs16Distribution, resolveCs16LaunchTarget } from './cs16-installation'
import { getGameSettings } from './game-settings'
import { launchMacGame } from './mac-xash-session'
import { usesWindowsXash, windowsXashSettings } from './windows-xash'

export async function launchDiscordGame(link: { id: string; action: string; apiOrigin: string }, busy: () => boolean) {
  const url = new URL('/live-games/' + link.id + '/' + link.action + '?format=json', link.apiOrigin)
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(8000) })
  if (!response.ok) throw new Error('This game is no longer available.')
  const value: unknown = await response.json()
  if (!value || typeof value !== 'object' || !('action' in value) || value.action !== link.action ||
      !('id' in value) || value.id !== link.id || !('host' in value) || typeof value.host !== 'string' ||
      !/^[a-z0-9.-]{1,253}$/i.test(value.host) || !('port' in value) || typeof value.port !== 'number' ||
      !Number.isInteger(value.port) || value.port < 1 || value.port > 65535) throw new Error('Invalid live game address.')
  const addresses = await lookup(value.host, { family: 4, all: true })
  if (!addresses.length || addresses.some(item => !isPublicIPv4(item.address))) throw new Error('Invalid live game address.')
  const address = addresses[0].address + ':' + value.port
  const saved = await getGameSettings()
  const settings = usesWindowsXash() ? await windowsXashSettings(saved) : saved
  if (busy()) throw new Error('Finish your current match first.')
  const args = ['+connect', address]
  if (process.platform === 'darwin' || usesWindowsXash()) {
    await launchMacGame(settings, link.id, args)
    return
  }
  const exe = settings.cs16ExecutablePath
  if (!exe || classifyCs16Distribution(exe) === 'steam') {
    await shell.openExternal('steam://connect/' + address)
    return
  }
  const target = await resolveCs16LaunchTarget(exe)
  const child = spawn(target.executable, [...target.argumentPrefix, ...args], { cwd: dirname(exe), detached: true, stdio: 'ignore', shell: false })
  await new Promise<void>((resolve, reject) => {
    child.once('spawn', resolve)
    child.once('error', reject)
  })
  child.unref()
}
