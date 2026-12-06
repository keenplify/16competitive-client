import { stageMatchStickers } from './sticker-delivery'
import type { SteamProtonRuntime } from './steam-proton'
import { encodeHudFrame } from './hud-frame'
import { beginGamePerformance, captureGamePerformance } from './game-performance'
import { createStandaloneRestartHandoff } from './standalone-restart'
import { createHash, randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { constants, watch, type FSWatcher } from 'node:fs'
import {
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  rm,
  stat,
  unlink,
  writeFile
} from 'node:fs/promises'
import { join } from 'node:path'
import { release } from 'node:os'
import { app, BrowserWindow } from 'electron'
import { getSessionToken, getSessionUsername } from '../auth'
import { API_BASE_URL, LOCAL_DEVELOPMENT } from '../config'
import { serializeCrosshairConfig, type CrosshairProfile } from '../../shared/crosshair'
import type { GameSettings } from '../../shared/game-settings'
import { getGameSettings } from './game-settings'
import { WindowsCosmeticInstallation } from './windows-cosmetic-installation'
import { isNextClientInstallation } from './windows-cosmetic-compatibility'
import { WindowsNextClientInstallation } from './windows-nextclient-installation'
import { buildSteamScoreboardWrapper } from './steam-scoreboard-wrapper'
import { ScoreboardCleanupQueue } from './scoreboard-cleanup'
import { ScoreboardWatchdog } from './scoreboard-watchdog'
import type { ScoreboardHealth } from './scoreboard-watchdog'
import { createScoreboardReporter } from './scoreboard-report'
import type { ScoreboardIncident } from './scoreboard-report'
import { reportDiagnosticIssue } from '../diagnostic-logs'
import { KillCardTracker, type KillCardView } from './kill-card-tracker'
import { KillCardPrediction, parseLocalDeathNotices } from './kill-card-prediction'
import { writeLiveSessionFile } from './live-session-file'
import { matchJoinInfoKey } from './match-join-info-key'
import { decodeScoreboardDelta } from './scoreboard-transport'
import { mergeNativeScores, readNativeScores } from './native-scoreboard'
import { SessionLease } from './session-lease'
import type { CosmeticRuntime, GoldSrcModDirectory } from './goldsrc-client-capabilities'
import { createPartnerUiWindow, PartnerHtmlRenderer } from './partner-html-renderer'
import type { PartnerUiPage } from '../../shared/partner-ui'

const MAX_FEED_BYTES = 8192
const MAX_FRAME_BYTES = 512 * 1024
const FRAME_WIDTH = 1104
const FRAME_HEIGHT = 720
const CARD_WIDTH = 480
const CARD_HEIGHT = 280
const INTERVAL_MS = 500
const cleanupQueue = new ScoreboardCleanupQueue()

const writeCrosshairConfig = async (
  directory: string,
  crosshair: CrosshairProfile
): Promise<void> => {
  const destination = join(directory, 'crosshair.conf')
  await writeLiveSessionFile(destination, serializeCrosshairConfig(crosshair))
}

const readBoundedFeed = async (response: Response): Promise<string | null> => {
  if (!response.body) return null
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_FEED_BYTES) return null
      chunks.push(value)
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, total))
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}

type Snapshot = {
  map: string
  round: number
  roundWinners: string | null
  mode: 'ffa' | 'competitive'
  straightScoreLine?: boolean
  showBotTags?: boolean
  players: {
    id: number
    team: number
    name: string
    kills: number
    assists: number
    deaths: number
    ping: number
    alive: boolean
    memberVip?: boolean
    bot: boolean
  }[]
} | null

interface MacHudContext {
  token: () => string | null
  username: string
  settings: Awaited<ReturnType<typeof getGameSettings>>
  modulePath: string
}

export class ScoreboardOverlaySession {
  private prepareStickers?: () => Promise<boolean>

  private stickerTask?: Promise<boolean>

  async prepareGameStickers(): Promise<boolean> {
    const prepare = this.prepareStickers
    this.prepareStickers = undefined
    if (!this.stopped && prepare) this.stickerTask = prepare()
    return this.stickerTask ?? true
  }
  private joinRecoveryTask: Promise<void> | null = null
  /** Backend-issued match credential only; the account bearer stays in main. */
  async updateJoinRecovery(joinToken: string, identityMatchId = this.matchId): Promise<void> {
    if (this.stopped) return
    if (!/^[A-Za-z0-9_-]{32,64}$/.test(joinToken)) throw new Error('Invalid match join token')
    const task = writeLiveSessionFile(
      join(this.directory, 'join-recovery.state'),
      `${matchJoinInfoKey(identityMatchId)}\n${joinToken}\n`
    )
    this.joinRecoveryTask = task
    try {
      await task
    } catch {
      // This optional backup must never prevent the primary game connection.
      console.warn('[GameLaunch] could not update native backup authentication handoff')
    } finally {
      if (this.joinRecoveryTask === task) this.joinRecoveryTask = null
    }
  }
  readonly directory: string
  readonly modulePath: string
  readonly steamWrapperPath: string
  readonly usesNextClientHost: boolean
  private readonly feedPath: string
  private readonly killCardTracker = new KillCardTracker()
  private readonly killCardPrediction = new KillCardPrediction()
  private boardVisible = false
  private frameRequestedAt: number | null = null
  private customScoreboardEnabled?: boolean
  private scoreboardPermitted = false
  private lightweightHud = false
  private cardPaintTimer: ReturnType<typeof setTimeout> | null = null
  private killCardsEnabled = false
  private lastKillCardState: string | null = null
  private lastKillCardKinds = ''
  private lastCardFrameAt = 0
  private lastCardPng: Buffer | null = null
  private cardStateTask: Promise<void> = Promise.resolve()
  private eventWatcher: FSWatcher | null = null
  private eventReadTask: Promise<void> | null = null
  private eventOffset = 0
  private readonly window: BrowserWindow
  private readonly cardsWindow: BrowserWindow
  private partnerRenderer: PartnerHtmlRenderer | null = null
  private readonly readSnapshot: (directory: string) => Snapshot
  private timer: NodeJS.Timeout | null = null
  private presentationTimer: NodeJS.Timeout | null = null
  private presenting = false
  private transportFeed: string | null = null
  private transportRevision: string | null = null
  private transportMode = false
  private forceFullFeed = false
  private lastPresentation = ''
  private lastRoundAccolade: string | null = null
  private busy = false
  private refreshTask: Promise<void> | null = null
  private frameTask: Promise<void> | null = null
  private cardFrameTask: Promise<void> | null = null
  private watchdog: ScoreboardWatchdog | null = null
  private rendererCrashed = false
  private rendererExitReason: string | null = null
  private feedVersion: string | null = null
  private lastFeedAt: number | null = null
  private readonly requests = new AbortController()
  private frameWriting = false
  private cardFrameWriting = false
  private stopped = false
  private terminalMatch = false
  private readonly lease: SessionLease
  private lastSnapshot: Snapshot = null
  private feedAvailable = false
  private reportedUnavailable = false
  private feedOutageAt: number | null = null
  private readonly reportIncident = createScoreboardReporter(reportDiagnosticIssue)
  private readonly windowsInstallation:
    WindowsCosmeticInstallation | WindowsNextClientInstallation | null

  private constructor(
    private readonly matchId: string,
    private readonly apiUrl: URL,
    directory: string,
    modulePath: string,
    window: BrowserWindow,
    cardsWindow: BrowserWindow,
    readSnapshot: (directory: string) => Snapshot,
    private readonly parseSnapshot: (feed: string) => Snapshot,
    windowsInstallation: WindowsCosmeticInstallation | WindowsNextClientInstallation | null,
    private readonly mac?: MacHudContext
  ) {
    this.directory = directory
    this.lease = new SessionLease(directory)
    this.modulePath = modulePath
    this.steamWrapperPath = join(app.getPath('userData'), 'scoreboard-steam-wrapper.sh')
    this.window = window
    this.cardsWindow = cardsWindow
    this.readSnapshot = readSnapshot
    this.windowsInstallation = windowsInstallation
    this.usesNextClientHost = windowsInstallation instanceof WindowsNextClientInstallation
    this.feedPath = join(directory, 'game/cstrike/addons/amxmodx/data/16c_scoreboard.tsv')
  }

  async updateCrosshair(crosshair: CrosshairProfile): Promise<void> {
    if (!this.stopped) await writeCrosshairConfig(this.directory, crosshair)
  }

  async updateMacHud(settings: GameSettings): Promise<void> {
    if (this.stopped || this.terminalMatch || !this.mac?.token()) return
    this.mac.settings = settings
    await Promise.all([this.updateCrosshair(settings.crosshair), this.updateHudPreferences(settings)])
  }

  async updateHudPreferences(settings: GameSettings): Promise<void> {
    if (this.stopped || this.terminalMatch) return
    this.killCardsEnabled = settings.nextClientIntegrationEnabled && settings.killCardsEnabled
    this.customScoreboardEnabled = settings.customScoreboardEnabled
    const showScoreboard = this.mac
      ? this.scoreboardPermitted && this.customScoreboardEnabled !== false
      : (this.customScoreboardEnabled ?? this.scoreboardPermitted)
    await Promise.all([
      writeLiveSessionFile(join(this.directory, 'scoreboard.disabled'), showScoreboard ? '0\n' : '1\n'),
      writeLiveSessionFile(join(this.directory, 'kill-cards.enabled'), this.killCardsEnabled ? '1\n' : '0\n'),
      this.syncKillCards(this.readSnapshot(this.directory))
    ])
  }

  private paintCardsFor(milliseconds: number): void {
    if (this.stopped || this.cardsWindow.isDestroyed()) return
    if (this.cardPaintTimer) clearTimeout(this.cardPaintTimer)
    this.cardsWindow.webContents.startPainting()
    this.cardsWindow.webContents.invalidate()
    this.cardPaintTimer = setTimeout(() => {
      this.cardPaintTimer = null
      if (!this.cardsWindow.isDestroyed()) this.cardsWindow.webContents.stopPainting()
    }, milliseconds)
  }

  private async syncKillCards(snapshot: Snapshot): Promise<void> {
    const username = this.mac?.username ?? getSessionUsername()
    const authoritative = this.killCardTracker.update(snapshot, username)
    const cards = this.killCardPrediction.updateAuthoritative(
      authoritative,
      snapshot,
      username,
      Date.now()
    )
    await this.queueKillCardDisplay(cards)
  }

  private queueKillCardDisplay(cards: KillCardView | null): Promise<void> {
    const task = this.cardStateTask.then(() => this.writeKillCardDisplay(cards))
    this.cardStateTask = task.catch((error: unknown) =>
      console.warn('[Scoreboard] kill card state write failed', error)
    )
    return task
  }

  private async writeKillCardDisplay(cards: KillCardView | null): Promise<void> {
    if (this.stopped) return
    const state =
      this.killCardsEnabled && cards
        ? `${cards.mode} ${cards.count} ${cards.aceAt ?? 0} ${cards.side}\n`
        : null
    const kinds = this.killCardsEnabled ? (cards?.kinds ?? []).join(',') : ''
    if (state === this.lastKillCardState && kinds === this.lastKillCardKinds) return
    this.lastCardPng = null
    if (!this.cardsWindow.isDestroyed())
      this.cardsWindow.webContents.send(
        'kill-cards-count',
        this.killCardsEnabled ? (cards?.count ?? 0) : 0,
        cards?.mode ?? 'C',
        this.killCardsEnabled ? (cards?.aceAt ?? null) : null,
        cards?.side ?? 'T',
        this.killCardsEnabled ? (cards?.kinds ?? []) : [],
        this.lightweightHud
      )
    const destination = join(this.directory, 'kill-cards.state')
    if (state === null) {
      await unlink(destination).catch(() => undefined)
      await unlink(join(this.directory, 'kill-cards.png')).catch(() => undefined)
    } else {
      await writeLiveSessionFile(destination, state)
    }
    this.lastKillCardState = state
    this.lastKillCardKinds = kinds
    if (!this.cardsWindow.isDestroyed()) {
      if (state !== null && (cards?.count ?? 0) > 0) {
        this.paintCardsFor(this.lightweightHud ? 500 : Math.min(cards!.count, 16) * 280 + 1100)
      } else {
        if (this.cardPaintTimer) clearTimeout(this.cardPaintTimer)
        this.cardPaintTimer = null
        this.cardsWindow.webContents.stopPainting()
      }
    }
  }

  private scheduleLocalDeathRead(): void {
    if (this.stopped || this.eventReadTask) return
    this.eventReadTask = this.readLocalDeathEvents()
      .catch((error: unknown) => console.warn('[Scoreboard] local death notice read failed', error))
      .finally(() => {
        this.eventReadTask = null
      })
  }

  private async readLocalDeathEvents(): Promise<void> {
    const path = join(this.directory, 'kill-cards.events')
    const info = await lstat(path).catch(() => null)
    if (!info?.isFile() || info.size > 64 * 1024) return
    const file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    let bytes: Buffer
    try {
      const opened = await file.stat()
      if (!opened.isFile() || opened.size > 64 * 1024) return
      bytes = await file.readFile()
    } finally {
      await file.close()
    }
    if (this.stopped || bytes.length > 64 * 1024) return
    if (bytes.length < this.eventOffset) this.eventOffset = 0
    const end = bytes.lastIndexOf(10)
    if (end < this.eventOffset) return
    const lines = bytes.subarray(this.eventOffset, end + 1).toString('utf8')
    this.eventOffset = end + 1
    if (!this.killCardsEnabled || !this.feedAvailable) return
    const now = Date.now()
    for (const notice of parseLocalDeathNotices(lines)) this.killCardPrediction.predict(notice, now)
    await this.queueKillCardDisplay(this.killCardPrediction.view(now))
  }

  static async start(
    matchId: string,
    apiUrl = API_BASE_URL,
    gameRoot?: string,
    allowNextClientIntegration = true,
    serverEndpoint?: string,
    onStandaloneRestart?: () => Promise<void>,
    compatibility?: {
      gameDirectory: GoldSrcModDirectory
      runtime: CosmeticRuntime
      proton?: SteamProtonRuntime
      authFile?: { name: string; sha256: string }
    },
    partnerUi?: { serverId: string; connectionId: string; pages: PartnerUiPage[] },
    mac?: MacHudContext
  ): Promise<ScoreboardOverlaySession | null> {
    await cleanupQueue.wait()
    const wine = compatibility?.runtime === 'wine'
    const windowsProxy = (process.platform === 'win32' && !mac) || wine
    if (!serverEndpoint || !/^\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}$/.test(serverEndpoint))
      throw new Error('Native HUD requires the assigned IPv4 server endpoint')
    // The module follows GoldSrc's x86 architecture, not the launcher's host
    // architecture. ARM64 Linux runs the same game/module through translation.
    const supportedHost =
      (process.platform === 'linux' && ['x64', 'arm64'].includes(process.arch)) ||
      (process.platform === 'win32' && process.arch === 'x64') ||
      (process.platform === 'darwin' && process.arch === 'arm64' && mac !== undefined)
    if (!supportedHost) {
      console.warn('[Scoreboard] custom HUD unavailable', {
        matchId,
        reason: 'unsupported platform or architecture',
        platform: process.platform,
        architecture: process.arch
      })
      return null
    }
    if (windowsProxy && !gameRoot) {
      console.warn('[Scoreboard] custom HUD unavailable', {
        matchId,
        reason: 'Windows game root was not provided'
      })
      return null
    }
    const backend = new URL(apiUrl)
    if (
      backend.protocol !== 'https:' &&
      !(LOCAL_DEVELOPMENT && ['localhost', '127.0.0.1', '[::1]'].includes(backend.hostname))
    ) {
      console.warn('[Scoreboard] custom HUD unavailable', {
        matchId,
        reason: 'live scoreboard endpoint is not HTTPS',
        protocol: backend.protocol
      })
      return null
    }
    const native = app.isPackaged
      ? join(process.resourcesPath, 'native')
      : join(app.getAppPath(), `resources/native/linux-${process.arch}`)
    const modulePath = mac
      ? mac.modulePath
      : wine
        ? app.isPackaged
          ? join(process.resourcesPath, 'native', 'wine', 'papamo-cosmetic-module-win-x86.dll')
          : join(
              app.getAppPath(),
              'resources',
              'native',
              `linux-${process.arch}`,
              'wine',
              'papamo-cosmetic-module-win-x86.dll'
            )
        : join(native, 'papamo-cosmetic-module-linux-x86.so')
    if (
      process.platform === 'linux' &&
      !wine &&
      !(await stat(modulePath).catch(() => null))?.isFile()
    ) {
      console.warn('[Scoreboard] custom HUD unavailable', {
        matchId,
        reason: 'packaged Linux cosmetic module is missing',
        modulePath
      })
      return null
    }
    const assets = app.isPackaged
      ? join(process.resourcesPath, 'scoreboard')
      : join(app.getAppPath(), 'resources/scoreboard')
    const nextClient =
      !compatibility && process.platform === 'win32' && (await isNextClientInstallation(gameRoot!))
    const windowsInstallation = windowsProxy
      ? nextClient
        ? allowNextClientIntegration
          ? await WindowsNextClientInstallation.install(gameRoot!)
          : null
        : await WindowsCosmeticInstallation.install(
            gameRoot!,
            compatibility?.gameDirectory,
            compatibility?.runtime,
            compatibility?.authFile,
            compatibility?.proton
          )
      : null
    if (windowsProxy && !windowsInstallation) {
      console.warn('[Scoreboard] custom HUD unavailable', {
        matchId,
        reason:
          nextClient && !allowNextClientIntegration
            ? 'NextClient native HUD integration is disabled for this match after an earlier startup failure'
            : 'Windows native HUD integration could not be installed',
        nextClient,
        allowNextClientIntegration
      })
      return null
    }
    if (nextClient) {
      console.info('[Scoreboard] NextClient HUD diagnostics', {
        matchId,
        scoreboard: 'waiting for authenticated live scoreboard feed',
        teammateTags: 'requires a competitive live scoreboard feed',
        crosshair: 'using the 1.6 Competitive profile when the native host is ready'
      })
    }
    const directory =
      windowsInstallation?.sessionDirectory ??
      (await mkdtemp(join(app.getPath('userData'), `scoreboard-${randomUUID()}-`)))
    let window: BrowserWindow | null = null
    let cardsWindow: BrowserWindow | null = null
    let eventWatcher: FSWatcher | null = null
    let startupLease: SessionLease | null = null
    try {
      await mkdir(join(directory, 'game/cstrike/addons/amxmodx/data'), { recursive: true })
      await Promise.all(
        [
          'native-scoreboard.tsv',
          'native-scoreboard.tmp',
          'stickers.tsv',
          'sticker-textures.tsv',
          'overlay.png',
          'round-accolade.state',
          'round-accolade.support',
          'join-recovery.state',
          'game/cstrike/addons/amxmodx/data/16c_scoreboard.tsv'
        ].map((name) => rm(join(directory, name), { force: true }))
      )
      await writeFile(join(directory, 'manifest.json'), JSON.stringify({ matchId }), {
        mode: 0o600
      })
      let prepareStickers: (() => Promise<boolean>) | undefined
      if (gameRoot && !partnerUi && (!compatibility || compatibility.gameDirectory === 'cstrike')) {
        const token = mac ? mac.token() : getSessionToken()
        if (token)
          prepareStickers = () => stageMatchStickers({
            matchId,
            apiUrl,
            token,
            gameRoot,
            session: directory,
            isActive: () => !createdSession.stopped,
            stockRoot: mac?.settings.cs16FolderPath
              ? join(mac.settings.cs16FolderPath, 'cstrike')
              : undefined,
            wine
          }).catch((error) => {
            console.warn('[Stickers] match preparation unavailable; using ordinary models', {
              error: error instanceof Error ? error.message : String(error)
            })
            return false
          })
      }
      await writeFile(join(directory, 'server.endpoint'), `${serverEndpoint}\n`, { mode: 0o600 })
      await writeFile(join(directory, 'overlay.mode'), mac ? 'vgui-scoreboard\n' : 'scoreboard\n', {
        mode: 0o600
      })
      await writeFile(join(directory, 'overlay.enabled'), '1\n', { mode: 0o600 })
      if (
        windowsInstallation instanceof WindowsCosmeticInstallation &&
        windowsInstallation.nativeBoardSupported
      ) {
        await writeFile(join(directory, 'overlay.mode'), 'vgui-scoreboard\n', { mode: 0o600 })
      }
      await writeFile(join(directory, 'round-accolade.support'), '1\n', { mode: 0o600 })
      await writeFile(join(directory, 'scoreboard.visible'), '0\n', { mode: 0o600 })
      const gameSettings = mac?.settings ?? (await getGameSettings(true))
      await writeCrosshairConfig(directory, gameSettings.crosshair)
      // Steam starts app 10 from its own process, so the environment on
      // `steam -applaunch` is lost. A Steam Launch Options wrapper runs inside
      // the authenticated launch and reads this per-match session. It also
      // works for normal Steam launches: without an active session it simply
      // executes Valve's original command.
      if (!wine && !mac) {
        await writeFile(
          join(app.getPath('userData'), 'scoreboard-steam-wrapper.sh'),
          buildSteamScoreboardWrapper(directory, modulePath),
          { mode: 0o700 }
        )
      }
      const requireResource = createRequire(join(assets, 'scoreboard-feed.cjs'))
      const { readSnapshot, parseSnapshot } = requireResource(
        join(assets, 'scoreboard-feed.cjs')
      ) as {
        readSnapshot: (directory: string) => Snapshot
        parseSnapshot: (feed: string) => Snapshot
      }
      window = partnerUi
        ? createPartnerUiWindow()
        : new BrowserWindow({
            width: FRAME_WIDTH,
            height: FRAME_HEIGHT,
            frame: false,
            transparent: true,
            show: false,
            focusable: false,
            webPreferences: {
              offscreen: true,
              preload: join(assets, 'preload.cjs'),
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
              backgroundThrottling: false
            }
          })
      cardsWindow = partnerUi
        ? window
        : new BrowserWindow({
            width: CARD_WIDTH,
            height: CARD_HEIGHT,
            frame: false,
            transparent: true,
            show: false,
            focusable: false,
            webPreferences: {
              offscreen: true,
              preload: join(assets, 'preload.cjs'),
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
              backgroundThrottling: false
            }
          })
      const createdSession = new ScoreboardOverlaySession(
        matchId,
        backend,
        directory,
        modulePath,
        window,
        cardsWindow,
        readSnapshot,
        parseSnapshot,
        windowsInstallation,
        mac
      )
      createdSession.prepareStickers = prepareStickers
      startupLease = createdSession.lease
      createdSession.killCardsEnabled =
        gameSettings.nextClientIntegrationEnabled && gameSettings.killCardsEnabled
      await writeLiveSessionFile(
        join(directory, 'kill-cards.enabled'),
        createdSession.killCardsEnabled ? '1\n' : '0\n'
      )
      let partnerScoreboardAllowed = Boolean(partnerUi) && !mac
      if (partnerUi) {
        const token = getSessionToken()
        if (token) {
          const policyResponse = await fetch(
            new URL(
              `/partners/branding/server/${encodeURIComponent(partnerUi.serverId)}/scoreboard-policy`,
              backend
            ),
            {
              headers: { authorization: `Bearer ${token}` },
              redirect: 'error',
              signal: AbortSignal.timeout(3000)
            }
          ).catch(() => null)
          if (policyResponse?.ok) {
            const policy: unknown = await policyResponse.json().catch(() => null)
            if (policy && typeof policy === 'object' && 'customScoreboardEnabled' in policy)
              partnerScoreboardAllowed = policy.customScoreboardEnabled === true
          }
        }
      }
      createdSession.scoreboardPermitted = partnerScoreboardAllowed
      createdSession.customScoreboardEnabled = gameSettings.customScoreboardEnabled
      await writeFile(
        join(directory, 'scoreboard.disabled'),
        (
          mac
            ? partnerScoreboardAllowed && createdSession.customScoreboardEnabled !== false
            : (createdSession.customScoreboardEnabled ?? partnerScoreboardAllowed)
        )
          ? '0\n'
          : '1\n',
        { mode: 0o600 }
      )
      createdSession.lightweightHud = gameSettings.lightweightHud
      await writeLiveSessionFile(
        join(directory, 'hud-lightweight.enabled'),
        gameSettings.lightweightHud ? '1\n' : '0\n'
      )
      if (!partnerUi) {
        cardsWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
        cardsWindow.webContents.on('will-navigate', (event) => event.preventDefault())
        cardsWindow.webContents.setFrameRate(gameSettings.lightweightHud ? 4 : 30)
        cardsWindow.webContents.on('paint', (_event, _dirty, image) => {
          if (
            createdSession.stopped ||
            createdSession.cardFrameWriting ||
            !createdSession.killCardsEnabled ||
            !createdSession.feedAvailable
          )
            return
          if (
            createdSession.lastKillCardState === null ||
            /^. 0 /.test(createdSession.lastKillCardState)
          )
            return
          const png = encodeHudFrame(image, CARD_WIDTH, CARD_HEIGHT, 128 * 1024)
          if (!png) return
          createdSession.lastCardPng = png
          const destination = join(directory, 'kill-cards.png')
          createdSession.cardFrameWriting = true
          createdSession.cardFrameTask = writeLiveSessionFile(destination, png)
            .then(() => {
              createdSession.lastCardFrameAt = Date.now()
            })
            .catch((error: unknown) =>
              console.warn('[Scoreboard] kill card frame write failed', error)
            )
            .finally(() => {
              createdSession.cardFrameWriting = false
            })
        })
        window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
        window.webContents.on('will-navigate', (event) => event.preventDefault())
        window.webContents.setFrameRate(4)
        window.webContents.on('did-finish-load', () => {
          createdSession.lastPresentation = ''
        })
        window.webContents.on('render-process-gone', (_event, details) => {
          if (createdSession.stopped) return
          createdSession.rendererCrashed = true
          createdSession.rendererExitReason = details.reason
          console.warn('[Scoreboard] renderer exited', { matchId, reason: details.reason })
        })
        window.webContents.on('paint', (_event, _dirty, image) => {
          if (createdSession.stopped || createdSession.frameWriting || !createdSession.boardVisible)
            return
          const png = encodeHudFrame(image, FRAME_WIDTH, FRAME_HEIGHT, MAX_FRAME_BYTES)
          if (!png) return
          const presentation = createdSession.lastPresentation
          const destination = join(directory, 'overlay.png')
          createdSession.frameWriting = true
          createdSession.frameTask = writeLiveSessionFile(destination, png)
            .then(() => {
              if (presentation === createdSession.lastPresentation)
                createdSession.frameRequestedAt = null
            })
            .catch((error: unknown) => console.warn('[Scoreboard] frame write failed', error))
            .finally(() => {
              createdSession.frameWriting = false
            })
        })
        await window.loadFile(join(assets, 'index.html'))
        await cardsWindow.loadFile(join(assets, 'index.html'), {
          query: {
            overlay: 'kill-cards',
            gameVersion: compatibility?.gameDirectory === 'cstrk13' ? '1.3' : '1.6'
          }
        })
        cardsWindow.webContents.stopPainting()
      }
      const handleStandaloneRestart = createStandaloneRestartHandoff(async () => {
        await lstat(join(directory, 'restart.requested')).then(async () => {
          if (createdSession.stopped) return
          // Bounded, allowlisted diagnostics survive session cleanup in the
          // launcher log and submitted reports. Old helpers write "1".
          let restartReason = 'unavailable'
          const request = await open(join(directory, 'restart.requested'), 'r')
          try {
            const buffer = Buffer.alloc(64)
            const { bytesRead } = await request.read(buffer, 0, buffer.length, 0)
            const reason = buffer.subarray(0, bytesRead).toString('ascii').trim()
            if (
              [
                'lease-unavailable',
                'managed-launch-flag-missing',
                'server-mismatch',
                'disconnected-timeout',
                'connection-timeout'
              ].includes(reason)
            )
              restartReason = reason
          } finally {
            await request.close()
          }
          console.info('[Scoreboard] native module requested a clean standalone restart', {
            matchId,
            reason: restartReason
          })
          await onStandaloneRestart?.()
          await writeFile(join(directory, 'restart.ready'), '1\n', { mode: 0o600 })
          createdSession.stop()
        })
      })
      eventWatcher = watch(directory, (_event, filename) => {
        if (filename?.toString() === 'scoreboard.visible')
          void createdSession
            .present()
            .catch((error: unknown) => console.warn('[Scoreboard] visibility update failed', error))
        if (filename?.toString() === 'kill-cards.events') createdSession.scheduleLocalDeathRead()
        if (filename?.toString() === 'restart.requested') {
          void handleStandaloneRestart().catch((error: unknown) => {
            console.error('[Scoreboard] standalone restart handoff failed', error)
          })
        }
      })
      createdSession.eventWatcher = eventWatcher
      if (!partnerUi) {
        beginGamePerformance(
          directory,
          matchId,
          mac?.username ?? getSessionUsername() ?? '',
          gameSettings.lightweightHud
        )
      }
      await createdSession.lease.start()
      if (partnerUi) {
        await writeLiveSessionFile(join(directory, 'overlay.mode'), 'partner-ui\n')
        createdSession.partnerRenderer = new PartnerHtmlRenderer(
          window,
          directory,
          backend,
          partnerUi.serverId,
          partnerUi.connectionId,
          partnerUi.pages
        )
        createdSession.partnerRenderer.start()
        return createdSession
      }
      createdSession.eventWatcher.on('error', (error) => {
        console.warn('[Scoreboard] local death notice watcher failed', error)
        createdSession.eventWatcher?.close()
        createdSession.eventWatcher = null
      })
      window.webContents.send('scoreboard-self', mac?.username ?? getSessionUsername() ?? '')
      window.webContents.stopPainting()
      createdSession.timer = setInterval(() => createdSession.scheduleRefresh(), INTERVAL_MS)
      createdSession.timer.unref()
      createdSession.presentationTimer = setInterval(() => {
        void createdSession
          .present()
          .catch((error: unknown) => console.warn('[Scoreboard] presentation failed', error))
      }, 250)
      createdSession.presentationTimer.unref()
      createdSession.scheduleRefresh()
      createdSession.watchdog = new ScoreboardWatchdog(
        async () => {
          const [frame, enabled, mode] = await Promise.all([
            stat(join(directory, 'overlay.png')).catch(() => null),
            stat(join(directory, 'overlay.enabled')).catch(() => null),
            stat(join(directory, 'overlay.mode')).catch(() => null)
          ])
          return {
            feedReady:
              createdSession.feedAvailable && createdSession.readSnapshot(directory) !== null,
            rendererCrashed: createdSession.rendererCrashed,
            frameExpected: createdSession.boardVisible && createdSession.frameRequestedAt !== null,
            frameAgeMs:
              createdSession.frameRequestedAt !== null
                ? Date.now() - createdSession.frameRequestedAt
                : frame
                  ? Date.now() - frame.mtimeMs
                  : null,
            markersPresent: Boolean(enabled?.isFile() && mode?.isFile())
          }
        },
        async (reason, health) => {
          if (createdSession.stopped || createdSession.window.isDestroyed()) return
          console.warn('[Scoreboard] watchdog recovering overlay', { matchId, reason })
          try {
            await writeFile(
              join(directory, 'overlay.mode'),
              mac ? 'vgui-scoreboard\n' : 'scoreboard\n',
              { mode: 0o600 }
            )
            await writeFile(join(directory, 'overlay.enabled'), '1\n', { mode: 0o600 })
            if (
              windowsInstallation instanceof WindowsCosmeticInstallation &&
              windowsInstallation.nativeBoardSupported
            ) {
              await writeFile(join(directory, 'overlay.mode'), 'vgui-scoreboard\n', { mode: 0o600 })
            }
            if (createdSession.stopped) return
            if (reason !== 'session markers missing') {
              await createdSession.window.loadFile(join(assets, 'index.html'))
              if (createdSession.stopped) return
              createdSession.rendererCrashed = false
            }
            createdSession.lastPresentation = ''
            await createdSession.present()
            createdSession.scheduleRefresh()
            createdSession.reportProblem(reason, health, 'request completed')
          } catch (error) {
            createdSession.reportProblem(reason, health, 'failed', error)
            throw error
          }
        }
      )
      createdSession.watchdog.start()
      return createdSession
    } catch (error) {
      await startupLease
        ?.stop()
        .catch((leaseError: unknown) =>
          console.error('[Scoreboard] startup lease cleanup failed', leaseError)
        )
      eventWatcher?.close()
      if (window && !window.isDestroyed()) window.close()
      if (cardsWindow && !cardsWindow.isDestroyed()) cardsWindow.close()
      await rm(directory, { recursive: true, force: true })
      await windowsInstallation?.restore().catch(() => undefined)
      throw error
    }
  }

  static waitForCleanup(): Promise<void> {
    return cleanupQueue.wait()
  }

  private reportProblem(
    reason: string,
    health: Partial<ScoreboardHealth>,
    recovery: ScoreboardIncident['recovery'],
    error?: unknown
  ): void {
    if (this.stopped) return
    const snapshot = this.readSnapshot(this.directory)
    void this.reportIncident({
      matchId: this.matchId,
      client: this.usesNextClientHost
        ? 'NextClient'
        : process.platform === 'win32'
          ? 'Windows GoldSrc (other/unknown)'
          : 'Linux GoldSrc',
      platform: process.platform,
      architecture: process.arch,
      osRelease: release(),
      feedVersion: this.feedVersion,
      lastFeedAgeMs: this.lastFeedAt === null ? null : Date.now() - this.lastFeedAt,
      rendererExitReason: this.rendererExitReason,
      matchState: snapshot
        ? {
            map: snapshot.map,
            round: snapshot.round,
            mode: snapshot.mode,
            playerCount: snapshot.players.length
          }
        : null,
      reason,
      health,
      recovery,
      ...(error instanceof Error ? { error: error.message } : {})
    })
  }

  private scheduleRefresh(): void {
    if (this.stopped || this.terminalMatch || this.busy) return
    this.refreshTask = this.refresh().catch((error: unknown) =>
      console.warn('[Scoreboard] refresh failed', error)
    )
  }

  private async present(): Promise<void> {
    if (this.stopped || this.presenting || this.window.isDestroyed()) return
    this.presenting = true
    try {
      const visibilityPath = join(this.directory, 'scoreboard.visible')
      const metadata = await lstat(visibilityPath).catch(() => null)
      const visible =
        metadata?.isFile() &&
        metadata.size === 2 &&
        (await readFile(visibilityPath).catch(() => null))?.equals(Buffer.from('1\n'))
      if (this.stopped || this.window.isDestroyed()) return
      if (!visible) {
        this.window.webContents.stopPainting()
        this.boardVisible = false
        this.frameRequestedAt = null
        return
      }
      if (!this.boardVisible) {
        this.boardVisible = true
        this.lastPresentation = ''
        this.window.webContents.startPainting()
      }
      const native = await readNativeScores(join(this.directory, 'native-scoreboard.tsv'))
      if (this.stopped || this.window.isDestroyed()) return
      if (this.lastSnapshot && native)
        this.lastSnapshot = mergeNativeScores(this.lastSnapshot, native)
      const username = this.mac?.username ?? getSessionUsername() ?? ''
      const signature = JSON.stringify([username, this.lastSnapshot])
      if (signature !== this.lastPresentation) {
        this.frameRequestedAt ??= Date.now()
        this.window.webContents.send('scoreboard-self', username)
        this.window.webContents.send('scoreboard-snapshot', this.lastSnapshot)
        this.lastPresentation = signature
        this.window.webContents.invalidate()
      }
    } finally {
      this.presenting = false
    }
  }

  private async refresh(): Promise<void> {
    if (this.stopped || this.terminalMatch || this.busy) return
    this.busy = true
    try {
      const token = this.mac ? this.mac.token() : getSessionToken()
      if (!token) {
        this.lastSnapshot = null
        this.feedAvailable = false
        this.transportFeed = null
        this.transportRevision = null
        await unlink(this.feedPath).catch(() => undefined)
        throw new Error('No session')
      }
      const native = await readNativeScores(join(this.directory, 'native-scoreboard.tsv'))
      const nativeMode =
        !this.forceFullFeed &&
        !!(
          this.lastSnapshot?.players.length &&
          native &&
          this.lastSnapshot.players.every((player) =>
            native.some((row) => row.id === player.id && row.name === player.name)
          )
        )
      if (nativeMode !== this.transportMode) this.transportRevision = null
      this.transportMode = nativeMode
      const response = await fetch(
        new URL(`/matches/${encodeURIComponent(this.matchId)}/live-scoreboard`, this.apiUrl),
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'X-Scoreboard-Utilities': 'v1',
            'X-Scoreboard-Vip': 'v1',
            ...(nativeMode ? { 'X-Scoreboard-Mode': 'native-v1' } : {}),
            ...(this.transportRevision ? { 'X-Scoreboard-Base': this.transportRevision } : {})
          },
          redirect: 'error',
          signal: AbortSignal.any([this.requests.signal, AbortSignal.timeout(3000)])
        }
      )
      if ((response.ok && response.status !== 204) || response.status === 304) {
        const boardPolicy = response.headers.get('x-custom-scoreboard')
        if (boardPolicy !== null && boardPolicy !== '0' && boardPolicy !== '1')
          throw new Error('Invalid custom scoreboard policy')
        const permitted = boardPolicy !== '0'
        this.scoreboardPermitted = permitted
        await writeLiveSessionFile(
          join(this.directory, 'scoreboard.disabled'),
          (
            this.mac
              ? permitted && this.customScoreboardEnabled !== false
              : (this.customScoreboardEnabled ?? permitted)
          )
            ? '0\n'
            : '1\n'
        )
      }
      // Only an authenticated match member receives 410 for a terminal match.
      // Revoke live data immediately, but keep the fixed session lease until
      // game exit. Revoking ownership here makes the native module restart CS
      // while the player is still viewing the final round/result screen.
      if (response.status === 410) {
        console.info('[Scoreboard] match ended; stopping live feed until game exit', {
          matchId: this.matchId
        })
        this.terminalMatch = true
        this.feedAvailable = false
        this.transportFeed = null
        this.transportRevision = null
        // Tab may display the last authenticated result without refreshing any
        // live tactical data or extending its expiry.
        if (this.timer) clearInterval(this.timer)
        this.timer = null
        await unlink(this.feedPath).catch(() => undefined)
        return
      }
      if (response.status === 401 || response.status === 403) {
        this.lastSnapshot = null
        this.feedAvailable = false
        this.transportFeed = null
        this.transportRevision = null
        await unlink(this.feedPath).catch(() => undefined)
      }
      if ((!response.ok && response.status !== 304) || response.status === 204)
        throw new Error(`Scoreboard unavailable (HTTP ${response.status})`)
      const revision = response.headers.get('x-scoreboard-revision')
      let feed: string | null
      if (response.status === 304) {
        if (!this.transportFeed || !this.transportRevision || revision !== this.transportRevision)
          throw new Error('Scoreboard baseline missing')
        feed = this.transportFeed
      } else {
        feed = await readBoundedFeed(response)
        if (
          response.headers
            .get('content-type')
            ?.startsWith('application/vnd.16c.scoreboard-delta+json')
        ) {
          if (!feed || !this.transportFeed || !this.transportRevision)
            throw new Error('Scoreboard baseline missing')
          feed = decodeScoreboardDelta(this.transportFeed, this.transportRevision, feed)
        }
      }
      // parseSnapshot below is the single version/shape validator.
      if (!feed) throw new Error('Invalid scoreboard feed')
      if (
        revision &&
        (!/^[a-f0-9]{64}$/.test(revision) ||
          createHash('sha256').update(feed).digest('hex') !== revision)
      )
        throw new Error('Scoreboard revision mismatch')
      const snapshot = this.parseSnapshot(feed)
      if (!snapshot) throw new Error('Invalid scoreboard snapshot')
      const membershipSlots = new Set(
        (response.headers.get('x-scoreboard-members') ?? '').split(',')
      )
      for (const player of snapshot.players) {
        player.memberVip = !player.bot && membershipSlots.has(String(player.id))
      }
      const botTags = response.headers.get('x-scoreboard-bot-tags')
      if (botTags !== null && botTags !== '0' && botTags !== '1')
        throw new Error('Invalid scoreboard bot-tag policy')
      snapshot.showBotTags = botTags === '1'
      const roundLayout = response.headers.get('x-scoreboard-round-layout')
      if (roundLayout !== null && roundLayout !== 'straight' && roundLayout !== 'standard')
        throw new Error('Invalid scoreboard round layout')
      snapshot.straightScoreLine = roundLayout === 'straight'
      const accoladeHeader = response.headers.get('x-round-accolade')
      // A missing header can be a transient server-file read during replacement.
      // The native HUD enforces its own six-second expiry on the last valid award.
      if (accoladeHeader && accoladeHeader.length <= 220) {
        const accolade = Buffer.from(accoladeHeader, 'base64').toString('utf8')
        const fields = accolade.trimEnd().split('\t')
        if (
          /^\d{1,2}\t[12]\t[1-9]\t\d{1,2}\t\d{1,5}\t[^\t\r\n]{1,31}\n$/.test(accolade) &&
          Number(fields[0]) <= snapshot.round &&
          accolade !== this.lastRoundAccolade
        ) {
          await writeLiveSessionFile(join(this.directory, 'round-accolade.state'), accolade)
          this.lastRoundAccolade = accolade
          console.info('[Scoreboard] round accolade received', {
            matchId: this.matchId,
            round: Number(fields[0]),
            code: Number(fields[2])
          })
        }
      }
      const nativePayload = response.headers.get('x-scoreboard-mode') === 'native-v1'
      if (
        nativePayload &&
        !snapshot.players.every((player) =>
          native?.some((row) => row.id === player.id && row.name === player.name)
        )
      ) {
        this.forceFullFeed = true
        throw new Error('Native scoreboard roster changed; requesting full snapshot')
      }
      this.forceFullFeed = false
      if (this.stopped) return
      if ((this.mac ? this.mac.token() : getSessionToken()) !== token) {
        this.lastSnapshot = null
        this.feedAvailable = false
        this.transportFeed = null
        this.transportRevision = null
        await unlink(this.feedPath).catch(() => undefined)
        throw new Error('Scoreboard session changed')
      }
      if (this.mac) {
        const digest = createHash('sha256').update(feed).digest('hex')
        await writeLiveSessionFile(
          join(this.directory, 'scoreboard.policy'),
          `v1\n${digest}\n${snapshot.showBotTags ? 1 : 0} ${snapshot.straightScoreLine ? 1 : 0}\n`
        )
      }
      await writeLiveSessionFile(this.feedPath, feed)
      this.transportFeed = feed
      this.transportRevision = revision
      // Missing native rows retain their last displayed values until a full resync.
      const display =
        nativePayload && this.lastSnapshot
          ? mergeNativeScores(snapshot, this.lastSnapshot.players)
          : snapshot
      this.lastSnapshot = native ? mergeNativeScores(display, native) : display
      const feedVersion = feed.match(/^#16c-scoreboard-(v\d+)/)?.[1] ?? null
      if (!this.feedAvailable)
        console.info('[Scoreboard] live match feed ready', {
          matchId: this.matchId,
          feedVersion,
          mode: snapshot?.mode ?? null
        })
      this.feedAvailable = true
      this.feedVersion = feedVersion
      this.lastFeedAt = Date.now()
      this.reportedUnavailable = false
      this.feedOutageAt = null
      await this.syncKillCards(snapshot)
      this.scheduleLocalDeathRead()
    } catch (error) {
      if (this.stopped) return
      this.transportRevision = null
      // The server may be replacing its snapshot during a kill. Keep the last
      // authenticated frame through one short read gap instead of flashing off.
      if (this.feedAvailable && this.lastFeedAt !== null && Date.now() - this.lastFeedAt < 1000) {
        await this.queueKillCardDisplay(this.killCardPrediction.view(Date.now()))
        return
      }
      this.feedOutageAt ??= Date.now()
      if (Date.now() - this.feedOutageAt >= 30000) {
        this.reportProblem(
          'live scoreboard feed unavailable',
          {
            feedReady: false,
            rendererCrashed: this.rendererCrashed
          },
          'not attempted',
          error
        )
      }
      if (!this.reportedUnavailable) {
        console.warn('[Scoreboard] live match feed unavailable; retaining last scoreboard', {
          matchId: this.matchId,
          error: error instanceof Error ? error.message : String(error)
        })
        this.reportedUnavailable = true
      }
      this.feedAvailable = false
      // Retain the last match-scoped file without refreshing its timestamp.
      // Native live features still expire; Tab can display the previous board.
      await this.syncKillCards(null)
    } finally {
      if (!this.stopped) await captureGamePerformance(this.directory)
      this.busy = false
      await this.present()
      if (
        !this.stopped &&
        this.lastKillCardState !== null &&
        !/^. 0 /.test(this.lastKillCardState) &&
        this.cardPaintTimer === null &&
        Date.now() - this.lastCardFrameAt >= 1500 &&
        !this.cardsWindow.isDestroyed()
      ) {
        if (this.lastCardPng && !this.cardFrameWriting) {
          // Retain the native freshness limit without waking Chromium to repaint.
          this.cardFrameWriting = true
          this.cardFrameTask = writeLiveSessionFile(
            join(this.directory, 'kill-cards.png'),
            this.lastCardPng
          )
            .then(() => {
              this.lastCardFrameAt = Date.now()
            })
            .catch((error: unknown) => console.warn('[Scoreboard] card heartbeat failed', error))
            .finally(() => {
              this.cardFrameWriting = false
            })
        } else if (!this.lastCardPng) this.paintCardsFor(500)
      }
    }
  }

  stop(): void {
    if (this.stopped) return
    this.stopped = true
    if (this.cardPaintTimer) clearTimeout(this.cardPaintTimer)
    const leaseCleanup = this.lease
      .stop()
      .catch((error: unknown) => console.error('[Scoreboard] launcher lease cleanup failed', error))
    this.requests.abort()
    this.eventWatcher?.close()
    this.eventWatcher = null
    const watchdogTask = this.watchdog?.stop()
    const partnerTask = this.partnerRenderer?.stop()
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    if (this.presentationTimer) clearInterval(this.presentationTimer)
    this.presentationTimer = null
    if (!this.window.isDestroyed()) this.window.destroy()
    if (!this.cardsWindow.isDestroyed()) this.cardsWindow.destroy()
    const finalPerformance = captureGamePerformance(this.directory, true)
    cleanupQueue.enqueue(async () => {
      await Promise.allSettled([
        finalPerformance,
        leaseCleanup,
        this.refreshTask,
        this.frameTask,
        this.cardFrameTask,
        this.cardStateTask,
        this.eventReadTask,
        this.joinRecoveryTask,
        this.stickerTask,
        watchdogTask,
        partnerTask
      ])
      if (this.windowsInstallation) await this.windowsInstallation.queueRestore()
      else await rm(this.directory, { recursive: true, force: true })
    })
  }
}
