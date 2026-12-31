import { Cs13ModSetup, PartnerCs13InstallerSetting } from '../settings/Cs13ModSetup'
import { useCs13SetupKey } from '../settings/use-cs13-setup-key'
import { isMacWebPlay } from '../../../../shared/web-helper-link'
import { SettingsSearch } from './SettingsSearch'
import { CustomScoreboardSetting } from './CustomScoreboardSetting'
import { approvedPartnerReturnUrl } from '../../../../shared/partner-return'
import { NativeHelperSettingsPanel } from './NativeHelperSettingsPanel'
import { useWebHelperPromptStore } from '../matchmaking/web-helper-prompt.store'
import { WebNextClientDownload } from './WebNextClientDownload'
import { WebHelperSetup } from '../matchmaking/WebHelperSetup'
import { MatchNotificationSettings } from './MatchNotificationSettings'
import { LauncherThemeSetting } from './LauncherThemeSetting'
import { CommunitySettings } from '../partner-branding/CommunitySettings'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { LightweightHudSetting } from './LightweightHudSetting'
import { LegacyGameSettings } from './LegacyGameSettings'
import { GameVersionSwitch } from '../../components/ui/GameVersionSwitch'
import { usePartnerGamePreferenceStore } from './partner-game-preference.store'
import { useSettingsGameStore } from './settings-game.store'
import { PlayerPingSetting } from './PlayerPingSetting'
import {
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  Link2,
  LoaderCircle,
  LogOut,
  Power,
  ShieldCheck,
  XCircle
} from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type JSX } from 'react'
import type { SocialAuthProvider, SocialConnections } from '../../../../shared/auth'
import { CUSTOM_HUD_ENABLED } from '../../../../shared/custom-hud'
import { serverClockNow } from '../../../../shared/server-clock'
import { Button, ButtonLink } from '../../components/ui/Button'
import { SocialProviderIcon } from '../../components/ui/SocialProviderIcon'
import { MUSIC_SETS, isLauncherBgmId } from '../audio/audio.paths'
import { useAudioSettingsStore } from '../audio/audio.store'
import { VolumeControl } from '../audio/VolumeControl'
import { useAuthStore } from '../auth/auth.store'
import { useCommunityLinks, useDesktopAppUrl } from '../community/links'
import { useUpdaterStore } from '../updates/updater.store'
import { AssetDownloadSettings } from './AssetDownloadSettings'
import { ReplayStorageSetting } from './ReplayStorageSetting'
import { ReferralSettings } from './ReferralSettings'
import { ChangelogModal } from './ChangelogModal'
import { GoldsrcSettings } from './GoldsrcSettings'
import { CrosshairSettings } from './CrosshairSettings'
import { LanguageSettings } from '../i18n/LanguageSettings'
import { ClassicModeSetting } from './ClassicMode'
import { ChatTranslationSettings } from './ChatTranslationSettings'
import { useTranslation } from '../i18n/i18n'
import { useGameSettingsStore } from './game-settings.store'
import { VoicePttKeySetting } from '../voice/VoicePttKeySetting'
import { isMobileWeb, isWebRuntime } from '../../web-runtime'
import { EmailSettings } from '../auth/EmailPrompt'
import { DiscordNotificationSettings } from './DiscordNotificationSettings'
import { useNavigationStore } from '../navigation/navigation.store'

const usernamePattern = /^[A-Za-z0-9_]{3,32}$/
type SettingsSection = 'general' | 'crosshair' | 'audio' | 'assets' | 'credentials'
const socialProviderLabel = (provider: SocialAuthProvider): string =>
  provider === 'steam'
    ? 'Steam'
    : provider === 'google'
      ? 'Google'
      : provider === 'facebook'
        ? 'Facebook'
        : 'Discord'

const readableError = (error: unknown): string =>
  error instanceof Error
    ? error.message.replace(/^Error:\s*/, '')
    : 'Something went wrong. Please try again.'

const revealDiscordControl = (target: HTMLElement | null): void => {
  if (!target) return
  target.scrollIntoView({ behavior: 'instant', block: 'start' })
  const control = target.querySelector<HTMLElement>('button:not(:disabled), input:not(:disabled)')
  const focusTarget = control ?? target
  focusTarget.focus({ preventScroll: true })
}

export function SettingsPage(): JSX.Element {
  const communityLinks = useCommunityLinks()
  const desktopAppUrl = useDesktopAppUrl()
  const { language, t } = useTranslation()
  const helperStatus = useWebHelperPromptStore((state) => state.status)
  const nativeHelperReady = useWebHelperPromptStore((state) => state.nativeReady)
  const searchContentRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLElement>(null)
  const generalRef = useRef<HTMLElement>(null)
  const crosshairRef = useRef<HTMLElement>(null)
  const audioRef = useRef<HTMLElement>(null)
  const assetsRef = useRef<HTMLElement>(null)
  const credentialsRef = useRef<HTMLElement>(null)
  const discordAccountRef = useRef<HTMLDivElement>(null)
  const discordNotificationsRef = useRef<HTMLDivElement>(null)
  const settingsTarget = useNavigationStore((state) => state.settingsTarget)
  const clearSettingsTarget = useNavigationStore((state) => state.clearSettingsTarget)
  const [activeSection, setActiveSection] = useState<SettingsSection>('general')
  const [changelogOpen, setChangelogOpen] = useState(false)

  const platform = useGameSettingsStore((state) => state.platform)
  const folderPath = useGameSettingsStore((state) => state.folderPath)
  const savedPath = useGameSettingsStore((state) => state.savedPath)
  const configFilePath = useGameSettingsStore((state) => state.configFilePath)
  const status = useGameSettingsStore((state) => state.status)
  const error = useGameSettingsStore((state) => state.error)
  const notice = useGameSettingsStore((state) => state.notice)
  const load = useGameSettingsStore((state) => state.load)
  const choose = useGameSettingsStore((state) => state.choose)
  const save = useGameSettingsStore((state) => state.save)
  const nextClientDetected = useGameSettingsStore((state) => state.nextClientDetected)
  const inGameEnhancementsEnabled = useGameSettingsStore(
    (state) => state.nextClientIntegrationEnabled
  )
  const nextClientIntegrationDisabledReason = useGameSettingsStore(
    (state) => state.nextClientIntegrationDisabledReason
  )
  const setInGameEnhancements = useGameSettingsStore((state) => state.setNextClientIntegration)
  const fastSwitchEnabled = useGameSettingsStore((state) => state.fastSwitchEnabled)
  const fastSwitchManaged = useGameSettingsStore((state) => state.fastSwitchManaged)
  const setupMode = useGameSettingsStore((state) => state.setupMode)
  const completeSetup = useGameSettingsStore((state) => state.completeSetup)
  const setFastSwitch = useGameSettingsStore((state) => state.setFastSwitch)
  const bgmVolume = useAudioSettingsStore((state) => state.bgmVolume)
  const sfxVolume = useAudioSettingsStore((state) => state.sfxVolume)
  const selectedBgmId = useAudioSettingsStore((state) => state.selectedBgmId)
  const setBgmVolume = useAudioSettingsStore((state) => state.setBgmVolume)
  const setSfxVolume = useAudioSettingsStore((state) => state.setSfxVolume)
  const setSelectedBgmId = useAudioSettingsStore((state) => state.setSelectedBgmId)
  const authStatus = useAuthStore((state) => state.status)
  const authError = useAuthStore((state) => state.error)
  const session = useAuthStore((state) => state.session)
  const checkUsername = useAuthStore((state) => state.checkUsername)
  const changeUsername = useAuthStore((state) => state.changeUsername)
  const refreshSession = useAuthStore((state) => state.refreshSession)
  const logout = useAuthStore((state) => state.logout)
  const currentVersion = useUpdaterStore((state) => state.currentVersion)
  const cs13Key = useCs13SetupKey()
  const webRuntime = isWebRuntime()
  // A phone has no game or helper, so settings that are only kept in them are left out.
  const mobile = isMobileWeb()
  const webHelperRequired = usePartnerBrandingStore(
    (state) => state.branding?.requireWebHelper === true
  )
  const hideGameDownloads = usePartnerBrandingStore(
    (state) => state.branding?.hideGameDownloads === true
  )
  // A partner login can limit the account to one game; the other game's setup is then hidden.
  const partnerGame = usePartnerGamePreferenceStore((state) => state.game)
  const selectedGame = useSettingsGameStore((state) => state.game)
  const selectGame = useSettingsGameStore((state) => state.select)
  const shownGame = partnerGame ?? selectedGame
  // Sits at the top of the game card, laid out as on Assets & downloads.
  const gameSwitch =
    webRuntime || partnerGame ? null : (
      <div
        className="mb-4 inline-flex h-9 items-center"
        role="group"
        aria-label={t('gameSetup.loadout')}
      >
        <GameVersionSwitch games={['cs16', 'cs13']} value={selectedGame} onSelect={selectGame} />
      </div>
    )
  const macWeb = webRuntime && isMacWebPlay()
  const canChangeCredentials = !!session && !session.partnerLogin
  const partnerLogin = webRuntime ? session?.partnerLogin : undefined
  const partnerReturnLabel =
    partnerLogin && approvedPartnerReturnUrl(partnerLogin.partnerId)
      ? t('partnerLogin.returnToPartner', { partner: partnerLogin.partnerName })
      : null
  useEffect(() => {
    if (webRuntime && (nativeHelperReady || (macWeb && helperStatus === 'electron')))
      void useGameSettingsStore.getState().load()
  }, [webRuntime, nativeHelperReady, macWeb, helperStatus])
  const showInGameAppearance =
    !mobile && (!webRuntime || macWeb || nativeHelperReady || desktopAppUrl !== null)

  const [newUsername, setNewUsername] = useState('')
  const [availability, setAvailability] = useState<'idle' | 'checking' | 'available' | 'taken'>(
    'idle'
  )
  const [usernameNotice, setUsernameNotice] = useState<string | null>(null)
  const [currentTime, setCurrentTime] = useState(serverClockNow)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null)

  const [socialConnections, setSocialConnections] = useState<SocialConnections | null>(null)
  const [socialLoading, setSocialLoading] = useState(true)
  const [connectingProvider, setConnectingProvider] = useState<SocialAuthProvider | null>(null)
  const [socialError, setSocialError] = useState<string | null>(null)
  const [socialNotice, setSocialNotice] = useState<string | null>(null)

  useEffect(() => {
    if (settingsTarget !== 'discord' || socialLoading) return
    revealDiscordControl(
      socialConnections?.discord.connected
        ? discordNotificationsRef.current
        : discordAccountRef.current
    )
    clearSettingsTarget()
  }, [settingsTarget, socialLoading, socialConnections, clearSettingsTarget])

  useEffect(() => {
    void load()
    void window.api.auth
      .getSocialConnections()
      .then(setSocialConnections)
      .catch((connectionError) => setSocialError(readableError(connectionError)))
      .finally(() => setSocialLoading(false))
  }, [load])

  const updateActiveSection = (): void => {
    const container = scrollRef.current
    const crosshair = crosshairRef.current
    const audio = audioRef.current
    const assets = assetsRef.current
    const credentials = credentialsRef.current
    if (!container || !audio || !assets || !credentials) return

    const containerTop = container.getBoundingClientRect().top
    const crosshairTop = crosshair
      ? crosshair.getBoundingClientRect().top - containerTop
      : Number.POSITIVE_INFINITY
    const audioTop = audio.getBoundingClientRect().top - containerTop
    const assetsTop = assets.getBoundingClientRect().top - containerTop
    const credentialsTop = credentials.getBoundingClientRect().top - containerTop
    const activationLine = Math.min(220, container.clientHeight * 0.3)

    if (credentialsTop <= activationLine) {
      setActiveSection('credentials')
    } else if (assetsTop <= activationLine) {
      setActiveSection('assets')
    } else if (audioTop <= activationLine) {
      setActiveSection('audio')
    } else if (crosshairTop <= activationLine) {
      setActiveSection('crosshair')
    } else {
      setActiveSection('general')
    }
  }

  useEffect(() => {
    updateActiveSection()
    window.addEventListener('resize', updateActiveSection)
    return () => window.removeEventListener('resize', updateActiveSection)
  }, [])

  const scrollToSection = (section: SettingsSection): void => {
    setActiveSection(section)
    const target =
      section === 'general'
        ? generalRef.current
        : section === 'crosshair'
          ? crosshairRef.current
          : section === 'audio'
            ? audioRef.current
            : section === 'assets'
              ? assetsRef.current
              : credentialsRef.current
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const usernameAvailableAt = session?.player.usernameChangeAvailableAt ?? null
  const usernameCooldownActive = (() => {
    if (!usernameAvailableAt) return false
    const availableAt = Date.parse(usernameAvailableAt)
    return Number.isFinite(availableAt) && availableAt > currentTime
  })()
  const usernameIsValid = usernamePattern.test(newUsername)
  const usernameMatchesCurrent =
    newUsername.toLocaleLowerCase('en-US') === session?.player.username.toLocaleLowerCase('en-US')
  const displayedAvailability =
    usernameCooldownActive || !usernameIsValid || usernameMatchesCurrent ? 'idle' : availability

  useEffect(() => {
    const timer = window.setInterval(() => setCurrentTime(serverClockNow()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (usernameCooldownActive || !usernameIsValid || usernameMatchesCurrent) return

    let cancelled = false
    const timer = setTimeout(() => {
      void checkUsername(newUsername).then((available) => {
        if (!cancelled) setAvailability(available ? 'available' : 'taken')
      })
    }, 350)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [checkUsername, newUsername, usernameCooldownActive, usernameIsValid, usernameMatchesCurrent])

  const handleUsernameSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (
      !canChangeCredentials ||
      displayedAvailability !== 'available' ||
      authStatus === 'changing_username'
    )
      return
    void changeUsername(newUsername).then((changed) => {
      if (changed) {
        setUsernameNotice('Username changed. You can change it again in 7 days.')
        setNewUsername('')
        setAvailability('idle')
      }
    })
  }

  const handleUsernameChange = (value: string): void => {
    setNewUsername(value)
    setUsernameNotice(null)
    const matchesCurrent =
      value.toLocaleLowerCase('en-US') === session?.player.username.toLocaleLowerCase('en-US')
    setAvailability(
      usernameCooldownActive || !usernamePattern.test(value) || matchesCurrent ? 'idle' : 'checking'
    )
  }

  const handlePasswordSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (!canChangeCredentials) return
    setPasswordError(null)
    setPasswordNotice(null)

    if (session?.player.hasPassword && !currentPassword) {
      setPasswordError('Enter your password to verify.')
      return
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      setPasswordError('New password must be 8–128 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.')
      return
    }

    setPasswordSaving(true)
    try {
      await window.api.auth.changePassword({
        ...(session?.player.hasPassword ? { currentPassword } : {}),
        newPassword
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordNotice(session?.player.hasPassword ? 'Password changed.' : 'Password created.')
      await refreshSession()
    } catch (passwordChangeError) {
      setPasswordError(readableError(passwordChangeError))
    } finally {
      setPasswordSaving(false)
    }
  }

  const handleConnectSocial = async (provider: SocialAuthProvider): Promise<void> => {
    if (connectingProvider) {
      if (connectingProvider === provider) {
        try {
          await window.api.auth.reopenSocial(provider)
        } catch (connectionError) {
          setSocialError(readableError(connectionError))
        }
      }
      return
    }
    setConnectingProvider(provider)
    setSocialError(null)
    setSocialNotice(null)
    try {
      const connections = await window.api.auth.connectSocial(provider)
      setSocialConnections(connections)
      if (provider === 'discord' && connections.discord.connected) {
        window.requestAnimationFrame(() => revealDiscordControl(discordNotificationsRef.current))
      }
      setSocialNotice(
        provider === 'steam'
          ? t('auth.steam.connected')
          : `${socialProviderLabel(provider)} connected.`
      )
    } catch (connectionError) {
      setSocialError(
        provider === 'steam' ? t('auth.steam.linkError') : readableError(connectionError)
      )
    } finally {
      setConnectingProvider(null)
    }
  }

  const cooldownLabel =
    usernameCooldownActive && usernameAvailableAt
      ? new Date(usernameAvailableAt).toLocaleString(language === 'tl' ? 'fil-PH' : language)
      : null

  const sectionButton = (section: SettingsSection, label: string): JSX.Element => {
    const active = activeSection === section
    return (
      <button
        type="button"
        onClick={() => scrollToSection(section)}
        className={`group relative w-full overflow-hidden  px-4 py-3 text-left text-sm font-medium transition-all duration-300 ${
          active
            ? 'translate-x-1 bg-sky-400/10 text-sky-300'
            : 'text-neutral-400 hover:translate-x-0.5 hover:bg-white/5 hover:text-neutral-200'
        }`}
      >
        <span
          className={`absolute inset-y-2 left-0 w-0.5 bg-sky-400 transition-all duration-300 ${
            active ? 'scale-y-100 opacity-100' : 'scale-y-0 opacity-0'
          }`}
        />
        {label}
      </button>
    )
  }

  const socialProviderRow = (provider: SocialAuthProvider): JSX.Element => {
    const connection = socialConnections?.[provider]
    const connected = connection?.connected === true
    const label = socialProviderLabel(provider)
    const connecting = connectingProvider === provider

    return (
      <div
        ref={provider === 'discord' ? discordAccountRef : undefined}
        tabIndex={provider === 'discord' ? -1 : undefined}
        className="scroll-mt-6 flex flex-col gap-4 border border-white/10 bg-black/20 p-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 items-center gap-3">
          <SocialProviderIcon provider={provider} className="size-9" />
          <div className="min-w-0">
            <p className="font-medium text-neutral-100">{label}</p>
            <p className="truncate text-xs text-neutral-400">
              {socialLoading
                ? 'Checking connection…'
                : connected
                  ? (connection.email ?? 'Connected')
                  : provider === 'steam'
                    ? t('auth.steam.connect')
                    : `Connect ${label} as another way to sign in.`}
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          className={
            connected
              ? 'min-w-36 border border-emerald-400/20 text-emerald-300 hover:bg-transparent'
              : 'min-w-36 border border-white/15 text-neutral-200 hover:bg-white/10'
          }
          disabled={
            socialLoading ||
            connected ||
            (connectingProvider !== null && connectingProvider !== provider)
          }
          onClick={() => void handleConnectSocial(provider)}
        >
          {connecting ? (
            <LoaderCircle className="mr-2 size-4 animate-spin" aria-hidden="true" />
          ) : connected ? (
            <CheckCircle2 className="mr-2 size-4" aria-hidden="true" />
          ) : (
            <Link2 className="mr-2 size-4" aria-hidden="true" />
          )}
          {connecting
            ? 'Reopen browser'
            : connected
              ? 'Connected'
              : provider === 'steam'
                ? t('auth.steam.link')
                : `Connect ${label}`}
        </Button>
      </div>
    )
  }

  return (
    <main
      ref={scrollRef}
      onScroll={updateActiveSection}
      className="h-[calc(100vh-5rem)] overflow-y-auto scroll-smooth text-white mobile:h-[calc(100dvh-3rem)]!"
      data-page-scroll="settings"
    >
      <div className="settings-content mx-auto max-w-6xl px-5 py-8 sm:px-8 lg:py-10 mobile:px-3! mobile:py-3!">
        <div className="mb-8 flex flex-col justify-between gap-6 lg:flex-row lg:items-start mobile:mb-3! mobile:flex-row! mobile:items-center! mobile:gap-3!">
          <div className="settings-heading min-w-0 flex-1">
            <p className="text-xs font-bold tracking-[0.2em] text-sky-400 uppercase mobile:hidden!">Settings</p>
            <h1 className="mt-2 text-3xl font-semibold mobile:mt-0! mobile:text-xl!">
              {webRuntime ? '1.6 Competitive settings' : 'Launcher settings'}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-neutral-400 mobile:hidden!">
              {webRuntime
                ? 'Configure browser audio, voice, language, and account credentials.'
                : 'Configure the game client, manage downloaded assets, and update your account credentials.'}
            </p>
          </div>
          <SettingsSearch
            contentRef={searchContentRef}
            className="relative z-30 w-full lg:ml-auto lg:w-80 lg:shrink-0 mobile:w-72! mobile:shrink-0!"
          />
        </div>

        <div className="settings-layout grid gap-8 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12 mobile:grid-cols-[11rem_minmax(0,1fr)]! mobile:gap-4!">
          <aside className="settings-navigation sticky top-0 z-20 -mx-5 bg-neutral-950/95 px-5 py-3 backdrop-blur lg:top-6 lg:mx-0 lg:self-start lg:bg-transparent lg:p-0 lg:backdrop-blur-none mobile:mx-0! mobile:max-h-[calc(100dvh-4.5rem)]! mobile:self-start! mobile:overflow-y-auto! mobile:bg-transparent! mobile:p-0! mobile:backdrop-blur-none!">
            <nav className="grid grid-cols-2 gap-1  border border-white/10 bg-neutral-900/85 p-1.5 lg:grid-cols-1 mobile:grid-cols-1!">
              {sectionButton('general', 'General')}
              {showInGameAppearance && sectionButton('crosshair', 'In-game appearance')}
              {sectionButton('audio', 'Voice & Audio')}
              {sectionButton('assets', 'Assets')}
              {sectionButton('credentials', 'Credentials')}
            </nav>

            <div className="mt-3 grid grid-cols-2 gap-1 lg:grid-cols-1 mobile:grid-cols-1!">
              <Button
                variant="ghost"
                className="justify-start border border-white/10 text-neutral-300 hover:bg-white/5 hover:text-white"
                onClick={() => setChangelogOpen(true)}
              >
                <BookOpen className="mr-2 size-4" aria-hidden="true" />
                Changelog
              </Button>
              <Button
                variant="ghost"
                className="justify-start border border-rose-400/20 bg-rose-400/5 text-rose-300 hover:bg-rose-400/10 hover:text-rose-200"
                disabled={
                  authStatus === 'logging_out' ||
                  authStatus === 'changing_username' ||
                  passwordSaving ||
                  connectingProvider !== null
                }
                onClick={() => void logout()}
              >
                <LogOut className="mr-2 size-4" aria-hidden="true" />
                {partnerReturnLabel ? (
                  <span data-i18n-skip>{partnerReturnLabel}</span>
                ) : authStatus === 'logging_out' ? (
                  'Signing out…'
                ) : (
                  'Sign out'
                )}
              </Button>
              {!webRuntime && (
                <Button
                  variant="ghost"
                  className="justify-start border border-white/10 text-neutral-400 hover:bg-white/5 hover:text-white"
                  onClick={() => void window.api.window.exit()}
                >
                  <Power className="mr-2 size-4" aria-hidden="true" />
                  Exit to desktop
                </Button>
              )}
              {webRuntime && desktopAppUrl && (
                <ButtonLink
                  href={desktopAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="secondary"
                  className="justify-start gap-2"
                >
                  <ExternalLink className="size-4" aria-hidden="true" />
                  Get desktop app
                </ButtonLink>
              )}
              <p className="col-span-2 px-3 pt-1 text-[11px] text-neutral-600 lg:col-span-1 mobile:col-span-1!">
                {webRuntime ? 'Web' : 'Launcher'}{' '}
                <span className="font-mono">{currentVersion ?? '…'}</span>
              </p>
              <nav
                className="col-span-2 mt-2 border-t border-white/10 px-3 pt-3 lg:col-span-1 mobile:col-span-1!"
                aria-label="Community links"
              >
                <p className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">
                  Follow &amp; support
                </p>
                <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1">
                  {communityLinks.map(({ label, href }) => (
                    <a
                      key={label}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-neutral-400 transition hover:text-sky-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
                    >
                      {label}
                      <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              </nav>
            </div>
          </aside>

          <div ref={searchContentRef} className="min-w-0">
            <section
              ref={generalRef}
              className="min-h-[50vh] scroll-mt-20 pb-16 lg:scroll-mt-8 lg:pb-24 mobile:scroll-mt-2! mobile:pb-8!"
            >
              <div className="mb-5">
                <p className="text-xs font-semibold tracking-[0.18em] text-neutral-400 uppercase">
                  General
                </p>
                <h2 className="mt-2 text-2xl font-semibold">Game client</h2>
              </div>

              <LanguageSettings />
              <LauncherThemeSetting className="mt-5 border border-white/10 bg-neutral-900/90 p-5 sm:p-7" />
              <CommunitySettings />
              <ChatTranslationSettings />
              {shownGame === 'cs16' && <ClassicModeSetting />}
              <GoldsrcSettings className="mt-5 sm:p-7" />
              {!webRuntime && shownGame === 'cs13' && <LegacyGameSettings header={gameSwitch} />}

              {mobile ? null : webRuntime ? (
                <>
                  <div className="mt-5 border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
                    <h3 className="text-lg font-semibold">
                      {t(webHelperRequired ? 'webHelperRequired.title' : 'webHelper.title')}
                    </h3>
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-400">
                      {t('webHelper.description')}
                    </p>
                    <WebHelperSetup className="mt-5" />
                    {partnerGame !== 'cs16' && <PartnerCs13InstallerSetting />}
                  </div>
                  {cs13Key && partnerGame !== 'cs16' && (
                    <div className="mt-5 border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
                      <h3 className="mb-3 text-lg font-semibold">CS 1.3 mod files</h3>
                      <Cs13ModSetup />
                    </div>
                  )}
                  {nativeHelperReady && <NativeHelperSettingsPanel />}
                  {partnerGame !== 'cs13' && !hideGameDownloads && (
                    <div className="mt-5 space-y-5 border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
                      <div>
                        <h3 className="text-lg font-semibold">Counter-Strike 1.6 on Steam</h3>
                        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-400">
                          {macWeb
                            ? 'The Mac Web Helper launches CS 1.6 using the game files from your Steam library.'
                            : 'Browser matches launch the Steam copy of Counter-Strike directly. You do not need to choose a local game folder or install launcher-managed files.'}
                        </p>
                        <Button
                          variant="secondary"
                          className="mt-5"
                          onClick={() => void window.api.window.openCounterStrikeSteamStore()}
                        >
                          <Download className="mr-2 size-4" aria-hidden="true" />
                          Open Counter-Strike on Steam
                        </Button>
                      </div>
                      {!macWeb && <WebNextClientDownload embedded />}
                    </div>
                  )}
                </>
              ) : shownGame !== 'cs16' ? null : (
                <div className="mt-5 border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
                  {gameSwitch}
                  <h3 className="text-lg font-semibold">Counter-Strike 1.6</h3>
                  <p className="mt-2 text-sm text-neutral-400">
                    {platform === 'darwin'
                      ? 'Choose your Steam library or cstrike folder. The launcher installs Xash3D and reads the game files from your selection.'
                      : 'Choose the game folder or its cstrike subfolder. The launcher will find the executable and save your selection automatically.'}
                  </p>

                  {status !== 'loading' && !folderPath && !hideGameDownloads && (
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border border-sky-400/20 bg-sky-400/5 p-4">
                      <p className="text-sm text-neutral-300">
                        Counter-Strike is not installed yet?
                      </p>
                      <Button
                        variant="ghost"
                        className="border border-sky-400/35 text-sky-300 hover:bg-sky-400/10 hover:text-sky-200"
                        onClick={() => void window.api.window.openCounterStrikeSteamStore()}
                      >
                        <Download className="mr-2 size-4" aria-hidden="true" />
                        Download on Steam
                      </Button>
                    </div>
                  )}

                  <label className="mt-6 block text-xs font-semibold tracking-wide text-neutral-400 uppercase">
                    Installation folder
                  </label>
                  <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                    <input
                      className="h-11 min-w-0 flex-1 border border-white/15 bg-black/40 px-3 font-mono text-sm text-neutral-200 outline-none focus:border-sky-400"
                      value={folderPath}
                      readOnly
                      placeholder="No Counter-Strike folder selected"
                    />
                    <Button
                      variant="ghost"
                      disabled={status !== 'idle'}
                      onClick={() => void choose()}
                    >
                      {platform === 'darwin' && status === 'saving'
                        ? 'Preparing Xash3D…'
                        : status === 'choosing'
                          ? 'Opening…'
                          : 'Browse'}
                    </Button>
                    {error && folderPath && folderPath !== savedPath && (
                      <Button disabled={status !== 'idle'} onClick={() => void save()}>
                        Retry save
                      </Button>
                    )}
                  </div>

                  <div className="mt-4 min-h-5 text-sm" aria-live="polite">
                    {notice && <p className="text-emerald-300">{notice}</p>}
                    {error && <p className="text-red-400">{error}</p>}
                  </div>

                  {configFilePath && (
                    <p className="mt-6 break-all border-t border-white/10 pt-4 text-xs text-neutral-400">
                      Saved locally in: <span className="font-mono">{configFilePath}</span>
                    </p>
                  )}
                </div>
              )}
              {/* These apply to every game, so they sit outside the per-game card. */}
              {!webRuntime && (
                <div className="mt-5 border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
                  <div
                    className={
                      setupMode
                        ? undefined
                        : '-mt-6 [&>div:first-child]:border-t-0 [&>div:first-child]:pt-0'
                    }
                  >
                    {setupMode && (
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-semibold text-neutral-100">
                            {setupMode === 'recommended' ? 'Recommended Setup' : 'Custom Setup'}
                          </p>
                          <p className="mt-1 text-xs leading-5 text-neutral-400">
                            Your first-run preference. You can adjust each feature below.
                          </p>
                        </div>
                        <Button
                          variant="secondary"
                          disabled={status !== 'idle'}
                          onClick={() => void completeSetup('recommended')}
                        >
                          Restore recommended
                        </Button>
                      </div>
                    )}

                    <div className="mt-6 flex items-start justify-between gap-5 border-t border-white/10 pt-5">
                      <div>
                        <p className="text-sm font-semibold text-neutral-100">
                          {t('settings.fastSwitch')}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-neutral-400">
                          {t('settings.fastSwitchDescription')}
                        </p>
                        {!fastSwitchManaged && (
                          <p className="mt-1 text-xs text-sky-300">
                            {t('settings.fastSwitchInherited')}
                          </p>
                        )}
                      </div>
                      <label className="relative mt-1 inline-flex shrink-0 cursor-pointer items-center">
                        <input
                          type="checkbox"
                          className="peer sr-only"
                          checked={fastSwitchEnabled}
                          onChange={(event) => void setFastSwitch(event.currentTarget.checked)}
                        />
                        <span className="h-6 w-11 border border-white/20 bg-neutral-700 transition peer-checked:border-violet-400 peer-checked:bg-violet-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-400 after:absolute after:top-1 after:left-1 after:size-4 after:bg-white after:transition-transform peer-checked:after:translate-x-5" />
                        <span className="sr-only">{t('settings.fastSwitchEnable')}</span>
                      </label>
                    </div>

                    <div className="mt-6 flex items-start justify-between gap-5 border-t border-white/10 pt-5">
                      <div>
                        <p className="text-sm font-semibold text-neutral-100">
                          In-game enhancements
                        </p>
                        <p className="mt-1 max-w-2xl text-xs leading-relaxed text-neutral-400">
                          {t('settings.enhancementsDescription')}
                        </p>
                        <p className="mt-3 max-w-2xl text-xs leading-relaxed text-amber-300">
                          {t('settings.anticheatNotice')}
                        </p>
                        {!inGameEnhancementsEnabled && nextClientIntegrationDisabledReason && (
                          <p className="mt-2 text-xs text-amber-300">
                            {nextClientIntegrationDisabledReason}
                          </p>
                        )}
                      </div>
                      <label className="relative mt-1 inline-flex shrink-0 cursor-pointer items-center">
                        <input
                          type="checkbox"
                          className="peer sr-only"
                          checked={inGameEnhancementsEnabled}
                          onChange={(event) =>
                            void setInGameEnhancements(event.currentTarget.checked)
                          }
                        />
                        <span className="h-6 w-11 border border-white/20 bg-neutral-700 transition peer-checked:border-violet-400 peer-checked:bg-violet-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-400 after:absolute after:top-1 after:left-1 after:size-4 after:bg-white after:transition-transform peer-checked:after:translate-x-5" />
                        <span className="sr-only">Enable in-game enhancements</span>
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {showInGameAppearance && (
              <section
                ref={crosshairRef}
                className="min-h-[50vh] scroll-mt-20 pb-16 lg:scroll-mt-8 lg:pb-24 mobile:scroll-mt-2! mobile:pb-8!"
              >
                <div className="mb-5">
                  <p className="text-xs font-semibold tracking-[0.18em] text-neutral-400 uppercase">
                    In-game appearance
                  </p>
                  <h2 className="mt-2 text-2xl font-semibold">HUD and crosshair</h2>
                </div>
                {(!webRuntime || macWeb || nativeHelperReady) && (
                  <ul className="mb-5 bg-neutral-900/90">
                    {!webRuntime && <LightweightHudSetting />}
                    <CustomScoreboardSetting />
                  </ul>
                )}
                {nextClientDetected ? (
                  <CrosshairSettings macWeb={macWeb} />
                ) : !CUSTOM_HUD_ENABLED ? (
                  <div className="border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
                    <p className="text-sm leading-relaxed text-neutral-300">
                      Custom in-game crosshairs are temporarily disabled while we revise
                      compatibility with different Counter-Strike clients. Your game&apos;s normal
                      crosshair remains active.
                    </p>
                  </div>
                ) : webRuntime && !nativeHelperReady && !macWeb ? (
                  <div className="border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
                    <p className="text-sm leading-relaxed text-neutral-300">
                      Custom crosshairs are available in the desktop launcher. Download it to edit
                      your crosshair and use it in Counter-Strike.
                    </p>
                    {desktopAppUrl && (
                      <a
                        href={desktopAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-5 inline-flex h-11 items-center border border-sky-400/35 px-4 text-sm font-semibold text-sky-300 transition hover:bg-sky-400/10 hover:text-sky-200"
                      >
                        <Download className="mr-2 size-4" aria-hidden="true" />
                        Download desktop launcher
                      </a>
                    )}
                  </div>
                ) : (
                  <CrosshairSettings macWeb={macWeb} />
                )}
              </section>
            )}

            <section
              ref={audioRef}
              className="min-h-[50vh] scroll-mt-20 pb-16 lg:scroll-mt-8 lg:pb-24 mobile:scroll-mt-2! mobile:pb-8!"
            >
              <div className="mb-5">
                <p className="text-xs font-semibold tracking-[0.18em] text-neutral-400 uppercase">
                  Voice & Audio
                </p>
                <h2 className="mt-2 text-2xl font-semibold">Voice and launcher audio</h2>
                <p className="mt-2 text-sm text-neutral-400">
                  Configure voice bindings, launcher music, and interface sound effects.
                </p>
              </div>

              <section className="border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
                <h3 className="text-lg font-semibold">Audio</h3>
                <p className="mt-1 text-sm text-neutral-400">
                  Control launcher music and interface sounds. These preferences are saved on this
                  device.
                </p>

                <label className="mt-6 block">
                  <span className="text-sm font-semibold text-neutral-200">
                    {t('audio.musicSet')}
                  </span>
                  <span className="mt-1 block text-xs text-neutral-500">
                    {t('audio.musicHelp')}
                  </span>
                  <select
                    className="mt-3 h-11 w-full border border-white/15 bg-black/40 px-3 text-sm text-neutral-200 outline-none focus:border-sky-400"
                    value={selectedBgmId}
                    onChange={(event) => {
                      const value = event.currentTarget.value
                      if (
                        value === 'automatic' ||
                        value === 'equipped-kit' ||
                        isLauncherBgmId(value)
                      )
                        setSelectedBgmId(value)
                    }}
                  >
                    <option value="automatic">{t('audio.automatic')}</option>
                    <option value="equipped-kit">{t('music.equippedBgm')}</option>
                    {MUSIC_SETS.map((set) => (
                      <option key={set.id} value={set.id}>
                        {set.label}
                      </option>
                    ))}
                  </select>
                  <span className="mt-2 block text-xs text-neutral-500">{t('music.bgmHelp')}</span>
                </label>

                <div className="mt-6 grid gap-6 sm:grid-cols-2">
                  <VolumeControl
                    label="Background music"
                    description="Launcher music volume. Music fades out when a match starts."
                    value={bgmVolume}
                    onChange={setBgmVolume}
                  />
                  <VolumeControl
                    label="Sound effects"
                    description="Navigation tabs, party invitations, matchmaking alerts, game-start, victory, and defeat sounds."
                    value={sfxVolume}
                    onChange={setSfxVolume}
                  />
                </div>
              </section>

              {(!webRuntime || nativeHelperReady) && <PlayerPingSetting />}
              {showInGameAppearance && <VoicePttKeySetting macWeb={macWeb} />}
            </section>

            <section
              ref={assetsRef}
              className="min-h-[50vh] scroll-mt-20 pb-16 lg:scroll-mt-8 lg:pb-24 mobile:scroll-mt-2! mobile:pb-8!"
            >
              <div className="mb-5">
                <p className="text-xs font-semibold tracking-[0.18em] text-neutral-400 uppercase">
                  Assets
                </p>
                <h2 className="mt-2 text-2xl font-semibold">Assets & downloads</h2>
                {!mobile && (
                  <p className="mt-2 text-sm text-neutral-400">
                    Check, download, or repair the managed game assets used by 1.6 Competitive.
                  </p>
                )}
              </div>

              {!mobile && <AssetDownloadSettings />}
              <ReplayStorageSetting />
            </section>

            <section
              ref={credentialsRef}
              className="min-h-[calc(100vh-8rem)] scroll-mt-20 pb-20 lg:scroll-mt-8 mobile:scroll-mt-2! mobile:pb-8!"
            >
              <div className="mb-5">
                <p className="text-xs font-semibold tracking-[0.18em] text-neutral-400 uppercase">
                  Credentials
                </p>
                <h2 className="mt-2 text-2xl font-semibold">Account credentials</h2>
                <p className="mt-2 text-sm text-neutral-400">
                  Manage your username, sign-in methods, and password.
                </p>
              </div>

              <ReferralSettings />

              {canChangeCredentials && (
                <div className="border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
                  <h3 className="text-lg font-semibold">Username</h3>
                  <p className="mt-1 text-sm text-neutral-400">
                    Visible to other players. You can change it once every 7 days.
                  </p>

                  <div className="mt-6 grid gap-2">
                    <span className="text-xs font-semibold tracking-wide text-neutral-400 uppercase">
                      Current username
                    </span>
                    <span className="font-mono text-base text-neutral-100">
                      {session?.player.username ?? '—'}
                    </span>
                  </div>

                  <form className="mt-5" onSubmit={handleUsernameSubmit}>
                    <label
                      htmlFor="settings-username"
                      className="block text-xs font-semibold tracking-wide text-neutral-400 uppercase"
                    >
                      New username
                    </label>
                    <div className="mt-2 flex flex-col gap-3 sm:flex-row">
                      <input
                        id="settings-username"
                        className="h-11 min-w-0 flex-1 border border-white/15 bg-black/40 px-3 text-sm text-neutral-200 outline-none focus:border-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
                        value={newUsername}
                        minLength={3}
                        maxLength={32}
                        pattern="[A-Za-z0-9_]+"
                        disabled={usernameCooldownActive || authStatus === 'changing_username'}
                        placeholder="player_name"
                        autoComplete="off"
                        onChange={(event) => handleUsernameChange(event.target.value)}
                      />
                      <Button
                        type="submit"
                        disabled={
                          usernameCooldownActive ||
                          authStatus === 'changing_username' ||
                          displayedAvailability !== 'available'
                        }
                      >
                        {authStatus === 'changing_username' ? 'Saving…' : 'Change username'}
                      </Button>
                    </div>
                    <p className="mt-2 text-xs text-neutral-400">
                      3–32 characters: letters, numbers, and underscores.
                    </p>

                    <div className="mt-3 min-h-6 text-sm" aria-live="polite">
                      {cooldownLabel && (
                        <p className="text-amber-300">
                          {t('settings.usernameCooldown', { date: cooldownLabel })}
                        </p>
                      )}
                      {!usernameCooldownActive && displayedAvailability === 'checking' && (
                        <p className="flex items-center gap-2 text-neutral-400">
                          <LoaderCircle className="size-4 animate-spin" /> Checking availability…
                        </p>
                      )}
                      {!usernameCooldownActive && displayedAvailability === 'available' && (
                        <p className="flex items-center gap-2 text-emerald-300">
                          <CheckCircle2 className="size-4" /> Username is available
                        </p>
                      )}
                      {!usernameCooldownActive && displayedAvailability === 'taken' && (
                        <p className="flex items-center gap-2 text-red-400">
                          <XCircle className="size-4" /> Username is already taken
                        </p>
                      )}
                      {usernameNotice && <p className="text-emerald-300">{usernameNotice}</p>}
                      {authError && <p className="text-red-400">{authError}</p>}
                    </div>
                  </form>
                </div>
              )}

              <div className="mt-5 border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
                <h3 className="text-lg font-semibold">Connected accounts</h3>
                <p className="mt-1 text-sm text-neutral-400">{t('auth.steam.accounts')}</p>

                <div className="mt-5 grid gap-3">
                  {socialProviderRow('steam')}
                  {socialProviderRow('google')}
                  {socialProviderRow('facebook')}
                  {socialProviderRow('discord')}
                </div>

                <div className="mt-3 min-h-6 text-sm" aria-live="polite">
                  {socialError && <p className="text-red-400">{socialError}</p>}
                  {socialNotice && <p className="text-emerald-300">{socialNotice}</p>}
                </div>
              </div>

              <div
                ref={discordNotificationsRef}
                tabIndex={-1}
                className="scroll-mt-6"
                aria-label={t('settings.discord.title')}
              >
                <EmailSettings />
                <MatchNotificationSettings />
                <DiscordNotificationSettings
                  connected={socialConnections?.discord.connected === true}
                />
              </div>

              {canChangeCredentials && (
                <div className="mt-5 border border-white/10 bg-neutral-900/90 p-5 sm:p-7">
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="mt-0.5 size-5 text-sky-400" aria-hidden="true" />
                    <div>
                      <h3 className="text-lg font-semibold">
                        {session?.player.hasPassword ? 'Change password' : 'Create password'}
                      </h3>
                      <p className="mt-1 text-sm text-neutral-400">
                        {session?.player.hasPassword
                          ? 'Verify your password before replacing it.'
                          : 'Add a password to enable username/password login for this account.'}
                      </p>
                    </div>
                  </div>

                  <form
                    className="mt-6 grid max-w-xl gap-4"
                    onSubmit={(event) => void handlePasswordSubmit(event)}
                  >
                    {session?.player.hasPassword && (
                      <div>
                        <label
                          htmlFor="verify-password"
                          className="text-xs font-semibold tracking-wide text-neutral-400 uppercase"
                        >
                          Verify password
                        </label>
                        <input
                          id="verify-password"
                          type="password"
                          autoComplete="current-password"
                          value={currentPassword}
                          disabled={passwordSaving}
                          onChange={(event) => setCurrentPassword(event.target.value)}
                          className="mt-2 h-11 w-full border border-white/15 bg-black/40 px-3 text-sm text-neutral-200 outline-none focus:border-sky-400 disabled:opacity-50"
                        />
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="new-password"
                        className="text-xs font-semibold tracking-wide text-neutral-400 uppercase"
                      >
                        New password
                      </label>
                      <input
                        id="new-password"
                        type="password"
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                        value={newPassword}
                        disabled={passwordSaving}
                        onChange={(event) => setNewPassword(event.target.value)}
                        className="mt-2 h-11 w-full border border-white/15 bg-black/40 px-3 text-sm text-neutral-200 outline-none focus:border-sky-400 disabled:opacity-50"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="confirm-password"
                        className="text-xs font-semibold tracking-wide text-neutral-400 uppercase"
                      >
                        Confirm new password
                      </label>
                      <input
                        id="confirm-password"
                        type="password"
                        minLength={8}
                        maxLength={128}
                        autoComplete="new-password"
                        value={confirmPassword}
                        disabled={passwordSaving}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        className="mt-2 h-11 w-full border border-white/15 bg-black/40 px-3 text-sm text-neutral-200 outline-none focus:border-sky-400 disabled:opacity-50"
                      />
                    </div>

                    <div className="min-h-6 text-sm" aria-live="polite">
                      {passwordError && <p className="text-red-400">{passwordError}</p>}
                      {passwordNotice && <p className="text-emerald-300">{passwordNotice}</p>}
                    </div>

                    <div>
                      <Button type="submit" disabled={passwordSaving}>
                        {passwordSaving
                          ? 'Saving…'
                          : session?.player.hasPassword
                            ? 'Change password'
                            : 'Create password'}
                      </Button>
                    </div>
                  </form>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
      {changelogOpen && <ChangelogModal onClose={() => setChangelogOpen(false)} />}
    </main>
  )
}
