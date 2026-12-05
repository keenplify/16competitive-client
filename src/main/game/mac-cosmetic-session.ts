import { app } from 'electron'
import { gunzipSync } from 'node:zlib'
import { lookup } from 'node:dns/promises'
import { open, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { macMatchMusicAssets, preloadMatchMusic, verifiedMatchMusic } from './match-music-preload'
import { managedAssetDestination } from './shared-model-directory'
import { writeLiveSessionFile } from './live-session-file'
import { basename, dirname, join } from 'node:path'
import { isIPv4 } from 'node:net'
import release from '../../../helper-release.json'
import {
  verifyHelperBinary,
  verifyCosmeticModule,
  verifyHelperRelease,
  type SignedHelperRelease
} from '../anticheat/helper-release-verifier'
import type { PartnerUiPage } from '../../shared/partner-ui'
import type { GameSettings } from '../../shared/game-settings'
import { allowedHelperApiOrigin } from '../../shared/web-helper-link'
import { ScoreboardOverlaySession } from './scoreboard-overlay'
import { goldSrcKeyCode, prepareVoicePtt, type VoiceTalkChannel } from './voice-ptt'

export interface MacCosmeticSession {
  prepareGameStickers: () => Promise<boolean>
  directory: string
  clientLibrary: string
  updateHud(settings: GameSettings): Promise<void>
  stop(): Promise<void>
}

async function readRegular(path: string, limit: number): Promise<Buffer> {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const info = await file.stat()
    if (!info.isFile() || info.size < 1 || info.size > limit)
      throw new Error('Invalid Mac cosmetic release file')
    const data = Buffer.alloc(info.size + 1)
    let offset = 0
    while (offset < data.length) {
      const { bytesRead } = await file.read(data, offset, data.length - offset, offset)
      if (!bytesRead) break
      offset += bytesRead
    }
    if (offset !== info.size) throw new Error('Mac cosmetic release file changed')
    return data.subarray(0, offset)
  } finally {
    await file.close()
  }
}

async function readLibrary(
  source: string,
  descriptor: { fileName: string; sizeBytes: number }
): Promise<Buffer> {
  const gzip = await readRegular(
    join(source, descriptor.fileName + '.gz'),
    descriptor.sizeBytes + 65536
  )
  return gunzipSync(gzip, { maxOutputLength: descriptor.sizeBytes })
}

async function fetchJson(
  url: URL,
  token?: string,
  limit = 8192,
  signal?: AbortSignal,
  localMusic = false
): Promise<unknown> {
  const response = await fetch(url, {
    headers: token
      ? { authorization: 'Bearer ' + token, ...(localMusic ? { 'X-16C-Local-Music': 'v1' } : {}) }
      : undefined,
    redirect: 'error',
    cache: 'no-store',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(4000)])
      : AbortSignal.timeout(4000)
  })
  if (!response.ok || !response.body) throw new Error('Mac cosmetic authorization unavailable')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.length
      if (size > limit) throw new Error('Invalid Mac cosmetic authorization')
      chunks.push(value)
    }
  } finally {
    await reader.cancel()
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

// Same one-sample PCM replacement channel as the standalone helper.
const silentWav = Buffer.from(
  '524946462600000057415645666d742010000000010001002256000044ac00000200100064617461020000000000',
  'hex'
)
async function stageMusic(
  session: string,
  gameRoot: string,
  api: URL,
  matchId: string,
  token: string,
  signal: AbortSignal
): Promise<void> {
  const root = await realpath(join(gameRoot, 'cstrike'))
  const manifest = (await fetchJson(
    new URL('/matches/' + encodeURIComponent(matchId) + '/assets', api),
    token,
    1024 * 1024,
    signal,
    true
  )) as { assets?: unknown; musicAssets?: unknown }
  const tracks = macMatchMusicAssets(manifest)
  if (/[\r\n\t]/.test(root) || !tracks.length) return
  const sha256 = createHash('sha256').update(silentWav).digest('hex')
  const silent = 'sound/16competitive/music/' + sha256.slice(0, 32) + '/audio.wav'
  await writeLiveSessionFile(await managedAssetDestination(root, silent), silentWav)
  const lines = ['#16c-music-v1', root, silent + '\t' + sha256]
  const destination = (path: string): Promise<string> => managedAssetDestination(root, path)
  const pending: typeof tracks = []
  for (const asset of tracks) {
    signal.throwIfAborted()
    if (await verifiedMatchMusic(await destination(asset.path), asset.sha256))
      lines.push(asset.path + '\t' + asset.sha256)
    else pending.push(asset)
  }
  const catalog = join(session, 'music-assets.tsv')
  if (lines.length > 3) await writeLiveSessionFile(catalog, lines.join('\n') + '\n')
  // A slow or missing individual cue must not delay the match launch.
  void (async () => {
    for (const asset of pending) {
      signal.throwIfAborted()
      try {
        await preloadMatchMusic(asset, destination, api, matchId, token, signal)
      } catch {
        signal.throwIfAborted()
        continue
      }
      signal.throwIfAborted()
      lines.push(asset.path + '\t' + asset.sha256)
      await writeLiveSessionFile(catalog, lines.join('\n') + '\n')
    }
  })().catch(() => {
    if (!signal.aborted) console.warn('[MacCosmetics] Match music download interrupted.')
  })
}

export async function prepareMacCosmetics(
  settings: GameSettings,
  matchId: string,
  apiOrigin: string,
  host: string,
  port: number,
  token: string,
  assertCurrent: () => void,
  onVoicePtt?: (active: boolean, channel: VoiceTalkChannel) => void,
  partner?: {
    serverId: string
    connectionId: string
    pages: () => Promise<PartnerUiPage[]>
    username: string
    presence: () => Promise<boolean>
  }
): Promise<MacCosmeticSession | undefined> {
  const windows = process.platform === 'win32' && process.env.SIXTEEN_WINDOWS_XASH === '1'
  const version = windows ? '0.1.112' : release.privateMacCosmeticsVersion
  if (!version || !settings.nextClientIntegrationEnabled || !settings.cs16ExecutablePath) return
  const source = windows
    ? join(dirname(settings.cs16ExecutablePath), '..', 'approved-sdk', version)
    : app.isPackaged
      ? join(process.resourcesPath, 'native')
      : join(app.getAppPath(), 'resources/native/mac-arm64')
  const manifestFile = join(source, 'manifest.json')
  const manifestBytes = await readRegular(manifestFile, 8192).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return null
      throw error
    }
  )
  if (!manifestBytes) return
  if (!allowedHelperApiOrigin(apiOrigin, false)) throw new Error('Invalid Mac match service')
  const envelope: SignedHelperRelease = JSON.parse(manifestBytes.toString('utf8'))
  const manifest = verifyHelperRelease(envelope, release.publicKeyPem)
  if (
    manifest.version !== version ||
    manifest.platform !== (windows ? 'win' : 'darwin') ||
    manifest.arch !== (windows ? 'x64' : 'arm64') ||
    !manifest.cosmeticModule
  )
    throw new Error('Unexpected Mac cosmetic release')
  const checkRelease = async (): Promise<void> => {
    const approved = (await fetchJson(
      new URL(
        '/helper-releases/' + version + '/' + manifest.platform + '/' + manifest.arch,
        release.registryUrl
      )
    )) as SignedHelperRelease | null
    if (approved?.manifest !== envelope.manifest || approved.signature !== envelope.signature)
      throw new Error('Mac cosmetic release is not approved')
  }
  const checkMembership = async (): Promise<string> => {
    assertCurrent()
    if (partner) return partner.username
    const member = (await fetchJson(
      new URL(
        '/matchmaking/matches/' + encodeURIComponent(matchId) + '/helper-connection',
        apiOrigin
      ),
      token
    )) as Record<string, unknown> | null
    if (
      member?.matchId !== matchId ||
      member.host !== host ||
      member.port !== port ||
      typeof member.playerName !== 'string' ||
      member.playerName.length > 64
    )
      throw new Error('Mac cosmetic session is no longer authorized')
    assertCurrent()
    return member.playerName
  }
  const clientFile = windows ? manifest.xashSdk?.['client_amd64.dll'] : manifest
  const moduleFile = windows
    ? manifest.xashSdk?.['papamo_cosmetic_module.dll']
    : manifest.cosmeticModule
  if (!clientFile || !moduleFile) throw new Error('Missing signed Xash SDK pair')
  const [client, module, username, address] = await Promise.all([
    windows
      ? readRegular(join(source, clientFile.fileName), clientFile.sizeBytes)
      : readLibrary(source, clientFile),
    windows
      ? readRegular(join(source, moduleFile.fileName), moduleFile.sizeBytes)
      : readLibrary(source, moduleFile),
    checkMembership(),
    isIPv4(host)
      ? Promise.resolve(host)
      : lookup(host, { family: 4 }).then((entry) => entry.address),
    checkRelease()
  ])
  if (windows) {
    for (const [bytes, descriptor] of [
      [client, clientFile],
      [module, moduleFile]
    ] as const) {
      if (
        bytes.length !== descriptor.sizeBytes ||
        createHash('sha256').update(bytes).digest('hex') !== descriptor.sha256
      )
        throw new Error('Windows Xash SDK integrity check failed')
    }
  } else {
    verifyHelperBinary(client, manifest)
    verifyCosmeticModule(module, manifest)
  }
  const gameRoot = dirname(settings.cs16ExecutablePath)
  const libs = join(gameRoot, 'cstrike/cl_dlls')
  if ((await realpath(libs)) !== libs) throw new Error('Invalid Mac client library directory')
  const stage = await mkdtemp(join(libs, '16c-'))
  let overlay: ScoreboardOverlaySession | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const musicAbort = new AbortController()
  const voice = onVoicePtt
    ? prepareVoicePtt(onVoicePtt, settings.voicePttKeys.join('|'))
    : undefined
  let stopped = false
  const stopOverlay = (): void => {
    stopped = true
    voice?.stop()
    musicAbort.abort()
    clearTimeout(timer)
    overlay?.stop()
  }
  const stop = async (): Promise<void> => {
    stopOverlay()
    await rm(stage, { recursive: true, force: true })
  }
  try {
    await Promise.all([
      writeFile(join(stage, clientFile.fileName), client, { mode: 0o500, flag: 'wx' }),
      writeFile(join(stage, moduleFile.fileName), module, { mode: 0o500, flag: 'wx' })
    ])
    overlay = await ScoreboardOverlaySession.start(
      matchId,
      apiOrigin,
      gameRoot,
      true,
      address + ':' + port,
      undefined,
      undefined,
      partner
        ? {
            serverId: partner.serverId,
            connectionId: partner.connectionId,
            pages: await partner.pages()
          }
        : undefined,
      {
        token: () => {
          try {
            assertCurrent()
            return token
          } catch {
            return null
          }
        },
        username,
        settings,
        modulePath: join(stage, moduleFile.fileName)
      }
    )
    if (!overlay) throw new Error('Could not prepare Mac match HUD')
    await Promise.all([
      writeFile(
        join(overlay.directory, 'xash-stock-root'),
        (await realpath(join(settings.cs16FolderPath!, 'cstrike'))) + '\n',
        { mode: 0o600 }
      ),
      voice
        ? voice.attachNative(overlay.directory)
        : writeFile(
            join(overlay.directory, 'ptt.keys'),
            settings.voicePttKeys.map(goldSrcKeyCode).join(' ') + '\n',
            { mode: 0o600 }
          ),
      writeFile(join(overlay.directory, 'player-ping.key'), settings.playerPingKey + '\n', {
        mode: 0o600
      }),
      writeFile(
        join(overlay.directory, 'kill-cards.enabled'),
        settings.killCardsEnabled ? '1\n' : '0\n',
        { mode: 0o600 }
      )
    ])
    await checkMembership()
    if (!partner)
      await stageMusic(
        overlay.directory,
        gameRoot,
        new URL(apiOrigin),
        matchId,
        token,
        musicAbort.signal
      ).catch(() => {
        if (!musicAbort.signal.aborted) console.warn('[MacCosmetics] Match music unavailable.')
      })
    let lastApproval = Date.now()
    const claimDeadline = Date.now() + 120_000
    let partnerClaimed = false
    const recheck = async (): Promise<void> => {
      try {
        await checkMembership()
        if (partner) {
          // The server-issued launch ticket only permits setup. Partner HUD messages
          // additionally require the plugin to claim it and confirm this player's presence.
          const present = await partner.presence()
          assertCurrent()
          if (stopped) return
          if (!present && (partnerClaimed || Date.now() >= claimDeadline))
            throw new Error('Partner connection expired')
          if (present && !partnerClaimed) {
            await writeLiveSessionFile(
              join(overlay!.directory, 'papamovgui2-server.enabled'),
              '1\n'
            )
            partnerClaimed = true
          }
        }
        if (Date.now() - lastApproval >= 60_000) {
          await checkRelease()
          lastApproval = Date.now()
        }
        if (!stopped) timer = setTimeout(() => void recheck(), 5000)
      } catch {
        stopOverlay()
      }
    }
    timer = setTimeout(() => void recheck(), 5000)
    return {
      prepareGameStickers: () => overlay!.prepareGameStickers(),
      directory: overlay.directory,
      clientLibrary: 'cl_dlls/' + basename(stage) + '/' + clientFile.fileName,
      updateHud: async (next) => {
        if (!stopped) await overlay?.updateMacHud(next)
      },
      stop
    }
  } catch (error) {
    await stop()
    throw error
  }
}
