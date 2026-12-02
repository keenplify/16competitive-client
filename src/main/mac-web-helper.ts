import { fetchAccountCrosshair } from './game/crosshair-sync'
import { DEFAULT_CROSSHAIR, parseNativeCrosshairConfig } from '../shared/crosshair'
// Standalone Apple Silicon Web Play entry point. Browser handoffs are single-use.
import { join } from 'node:path'
import { app, dialog, Menu, nativeImage, Tray } from 'electron'
import {
  parseWebHelperCheckLink,
  parseWebHelperLink,
  WEB_NATIVE_HELPER_PROTOCOL
} from '../shared/web-helper-link'
import { prepareMacWebPlay, joinMacWebMatch, webPlayMatchMode } from './game/mac-web-play'

let tray: Tray
let pending = Promise.resolve()
let playing: string | null = null
let receivedLink = false

async function handle(value: string): Promise<void> {
  const check = parseWebHelperCheckLink(value, false, WEB_NATIVE_HELPER_PROTOCOL)
  const join = parseWebHelperLink(value, false, WEB_NATIVE_HELPER_PROTOCOL)
  const link = join ?? check
  if (!link || check?.localSettings) throw new Error('Invalid Mac Web Play link.')
  if (join && playing) {
    if (playing === join.matchId) return
    throw new Error('Finish your current match first.')
  }
  const settings = await prepareMacWebPlay(true)
  const response = await fetch(new URL('/auth/web-handoff/consume', link.apiOrigin), {
    method: 'POST',
    redirect: 'error',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      token: link.handoff,
      clientKind: 'electron',
      clientVersion: app.getVersion()
    }),
    signal: AbortSignal.timeout(10_000)
  })
  if (!response.ok) throw new Error('The browser handoff expired. Try again from Web Play.')
  if (!join) return
  const session = await response.json()
  if (typeof session?.token !== 'string' || !session.token)
    throw new Error('Invalid Web Play session.')
  if ((await webPlayMatchMode(join, session.token)).startsWith('cs13_'))
    throw new Error('Mac Web Play supports CS 1.6.')
  // Browser handoffs have their own authenticated session and device key preferences.
  const matchSettings = { ...settings, crosshair: DEFAULT_CROSSHAIR }
  if (join.customScoreboardEnabled !== undefined)
    matchSettings.customScoreboardEnabled = join.customScoreboardEnabled
  if (join.voicePttKeys) {
    matchSettings.voicePttKeys = join.voicePttKeys
    matchSettings.voicePttKey = join.voicePttKeys[0]
  }
  try {
    const saved = await fetchAccountCrosshair(link.apiOrigin, session.token)
    if (
      saved &&
      typeof saved === 'object' &&
      'profile' in saved &&
      typeof saved.profile === 'string'
    )
      matchSettings.crosshair = parseNativeCrosshairConfig(saved.profile)
  } catch {
    console.warn('[Crosshair] Account settings unavailable for this match.')
  }
  playing = join.matchId
  try {
    await joinMacWebMatch(
      matchSettings,
      join,
      session.token,
      () => {
        playing = null
      },
      () => {
        void dialog.showMessageBox({
          type: 'warning',
          message: 'Some weapon stickers may be missing in this match.',
          detail:
            'Web Helper could not prepare all sticker graphics. Your match will continue and your equipped stickers are saved.'
        })
      }
    )
  } catch (error) {
    playing = null
    throw error
  }
}

function queue(action: () => Promise<void>): void {
  pending = pending
    .then(async () => {
      await app.whenReady()
      await action()
    })
    .catch(async (error: unknown) => {
      await dialog.showMessageBox({
        type: 'error',
        message: 'Mac Web Helper',
        detail: error instanceof Error ? error.message : 'Setup failed.'
      })
    })
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.setActivationPolicy('accessory')
  app.on('open-url', (event, value) => {
    event.preventDefault()
    receivedLink = true
    queue(() => handle(value))
  })
  // Stay registered while Safari is open or the game is running.
  app.on('window-all-closed', () => undefined)
  void app.whenReady().then(() => {
    const logo = nativeImage.createFromPath(join(process.resourcesPath, 'trayTemplate.png'))
    logo.setTemplateImage(true)
    tray = new Tray(logo)
    tray.setToolTip('1.6 Competitive Web Helper')
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: '1.6 Competitive Web Helper', enabled: false },
        { type: 'separator' },
        { label: 'Quit Web Helper', role: 'quit' }
      ])
    )
    if (!receivedLink)
      queue(async () => {
        await prepareMacWebPlay(true)
      })
  })
}
