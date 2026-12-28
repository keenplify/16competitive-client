import { app } from 'electron'
import { join } from 'node:path'
import { macGameDataRoot } from './mac-xash'
import type { WebHelperLink } from '../../shared/web-helper-link'
import type { GameSettings } from '../../shared/game-settings'
import { getGameSettings, chooseCs16Folder, saveGameSettings } from './game-settings'
import { clearMatchAssetPreload, startMatchAssetPreload } from './match-assets'
import { launchMacMatch } from './mac-xash-session'

export async function prepareMacWebPlay(detectSteam = false): Promise<GameSettings> {
  const settings = await getGameSettings()
  if (settings.cs16ExecutablePath) return settings
  const detected = detectSteam
    ? await macGameDataRoot(join(app.getPath('home'), 'Library/Application Support/Steam')).catch(
        () => null
      )
    : null
  const folder = detected ?? (await chooseCs16Folder())
  if (!folder) throw new Error('Choose a CS 1.6 installation to finish Mac Web Play setup.')
  return saveGameSettings(folder)
}

export async function joinMacWebMatch(
  settings: GameSettings,
  link: WebHelperLink,
  token: string,
  onExit?: () => void,
  onStickersUnavailable?: () => void
): Promise<void> {
  try {
    await startMatchAssetPreload(link.matchId, link.apiOrigin, undefined, 'cs16', token)
    await launchMacMatch(
      settings,
      link.matchId,
      link.apiOrigin,
      () => {
        clearMatchAssetPreload(link.matchId)
        onExit?.()
      },
      token,
      undefined,
      undefined,
      onStickersUnavailable
    )
  } catch (error) {
    clearMatchAssetPreload(link.matchId)
    throw error
  }
}

export async function webPlayMatchMode(link: WebHelperLink, token: string): Promise<string> {
  const connection = await fetch(
    `${link.apiOrigin}/matchmaking/matches/${link.matchId}/helper-connection`,
    {
      headers: { authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000)
    }
  )
  if (!connection.ok) throw new Error('Match connection is no longer available')
  const details: unknown = await connection.json()
  if (
    typeof details !== 'object' ||
    details === null ||
    (details as Record<string, unknown>).matchId !== link.matchId ||
    ![
      'cs13_3v3',
      'cs13_1v1',
      '5v5',
      '3v3',
      '2v2',
      'unrated',
      'legacy',
      'legacy_3v3',
      'ffa',
      'arena'
    ].includes(String((details as Record<string, unknown>).mode))
  )
    throw new Error('Invalid match connection')
  return String((details as Record<string, unknown>).mode)
}
