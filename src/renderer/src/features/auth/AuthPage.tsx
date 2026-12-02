import { Cs13ModSetup } from '../settings/Cs13ModSetup'
import { useCs13SetupKey } from '../settings/use-cs13-setup-key'
import { useDesktopAppUrl } from '../community/links'
import { hasPartnerPageContext } from '../partner-branding/partner-identity'
import { LauncherWindow } from '../../components/ui/LauncherWindow'
import { CommunityTransferDialog } from '../partner-branding/CommunityTransferPrompt'
import { useEffect, useRef, useState, type FormEvent, type JSX } from 'react'
import { LoaderCircle, Volume2, VolumeX } from 'lucide-react'
import { toast } from 'react-toastify'
import { Button } from '../../components/ui/Button'
import { PartnerLogo } from '../partner-branding/PartnerLogo'
import { PartnerBackground } from '../partner-branding/PartnerBackground'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { TextField } from '../../components/ui/TextField'
import { SetupCard } from '../../components/ui/SetupCard'
import { SocialProviderIcon } from '../../components/ui/SocialProviderIcon'
import { PapamoWordmark } from '../../components/ui/PapamoWordmark'
import { useAuthStore } from './auth.store'
import { PasswordResetPanel } from './PasswordResetPanel'
import { useIcafeBranchStore } from './icafe-branch.store'
import { useTranslation } from '../i18n/i18n'
import { UsernameSetupPage } from './UsernameSetupPage'
import { LobbyPage } from '../matchmaking/LobbyPage'
import { MatchLauncherPage } from '../matchmaking/MatchLauncherPage'
import { useMatchmakingStore } from '../matchmaking/matchmaking.store'
import { useGameSettingsStore } from '../settings/game-settings.store'
import { OnboardingPage } from '../settings/OnboardingPage'
import { WebHelperOnboardingPage } from '../matchmaking/WebHelperOnboardingPage'
import { useWebHelperPromptStore } from '../matchmaking/web-helper-prompt.store'
import { useOnboardingStore } from '../settings/onboarding.store'
import { isWebRuntime } from '../../web-runtime'
import { useAudioSettingsStore } from '../audio/audio.store'
import operationBackground from '../../assets/operations/pixel-water-background.png'

const socialProviderLabel = (provider: 'google' | 'facebook' | 'discord' | 'steam'): string =>
  provider === 'steam'
    ? 'Steam'
    : provider === 'google'
      ? 'Google'
      : provider === 'facebook'
        ? 'Facebook'
        : 'Discord'

export function AuthPage({ partnerSignInOnly = false }: { partnerSignInOnly?: boolean }): JSX.Element {
  const { t } = useTranslation()
  const desktopUrl = useDesktopAppUrl()
  const icafeBranch = useIcafeBranchStore((state) => state.status.info)
  const showPapamoGamesLogo = usePartnerBrandingStore(
    (state) => state.resolved && !state.branding && !hasPartnerPageContext()
  )
  const loadIcafeBranch = useIcafeBranchStore((state) => state.load)
  const mode = useAuthStore((state) => state.mode)
  const username = useAuthStore((state) => state.username)
  const email = useAuthStore((state) => state.email)
  const password = useAuthStore((state) => state.password)
  const status = useAuthStore((state) => state.status)
  const socialProvider = useAuthStore((state) => state.socialProvider)
  const socialPollToken = useAuthStore((state) => state.socialPollToken)
  const socialPasswordRequired = useAuthStore((state) => state.socialPasswordRequired)
  const error = useAuthStore((state) => state.error)
  const session = useAuthStore((state) => state.session)
  const registeredThisSession = useAuthStore((state) => state.registeredThisSession)
  const queueStatus = useMatchmakingStore((state) => state.queueStatus)
  const gameExited = useMatchmakingStore((state) => state.gameExited)
  const requiresGameSetup = useGameSettingsStore((state) => state.requiresGameSetup)
  const gameSettingsLoaded = useGameSettingsStore((state) => state.loaded)
  const setupCompleted = useGameSettingsStore((state) => state.setupCompleted)
  const setupCompletionPhase = useOnboardingStore((state) => state.completionPhase)
  const [dismissedCs13, setDismissedCs13] = useState('')
  const helperStatus = useWebHelperPromptStore(state => state.status)
  const helperAccountId = useWebHelperPromptStore((state) => state.accountId)
  const brandingResolved = usePartnerBrandingStore(state => state.resolved)
  const disableEmailCollection = usePartnerBrandingStore(s => !!(s.branding?.disableEmailCollection || s.joinedBranding?.disableEmailCollection))
  const hideNativeHelperSetup = usePartnerBrandingStore(state => state.branding?.hideNativeHelperSetup === true)
  const helperOnboardingOpen = useWebHelperPromptStore((state) => state.onboardingOpen)
  const resetOnboarding = useOnboardingStore((state) => state.reset)
  const loadGameSettings = useGameSettingsStore((state) => state.load)
  const setMode = useAuthStore((state) => state.setMode)
  const setUsername = useAuthStore((state) => state.setUsername)
  const setEmail = useAuthStore((state) => state.setEmail)
  const setPassword = useAuthStore((state) => state.setPassword)
  const submit = useAuthStore((state) => state.submit)
  const loginWithSocial = useAuthStore((state) => state.loginWithSocial)
  const submitSocialEmail = useAuthStore((state) => state.submitSocialEmail)
  const submitSocialPassword = useAuthStore((state) => state.submitSocialPassword)
  const restore = useAuthStore((state) => state.restore)
  const hasMaximized = useRef(false)
  const restoreStarted = useRef(false)
  const gameSettingsLoadStarted = useRef(false)
  const isLogin = mode === 'login'
  const [resetOpen, setResetOpen] = useState(false)
  const isSubmitting = status === 'submitting'
  const cs13Key = useCs13SetupKey()
  const webRuntime = isWebRuntime()
  const showOnboarding =
    !setupCompleted ||
    requiresGameSetup ||
    setupCompletionPhase === 'finishing' ||
    setupCompletionPhase === 'success' ||
    (import.meta.env.DEV && registeredThisSession && setupCompletionPhase !== 'done')
  const bgmVolume = useAudioSettingsStore((state) => state.bgmVolume)
  const setBgmVolume = useAudioSettingsStore((state) => state.setBgmVolume)
  const lastAudibleVolume = useRef(bgmVolume > 0 ? bgmVolume : 50)

  useEffect(() => {
    if (!error) return
    toast.error(error)
    useAuthStore.setState({ error: null })
  }, [error])

  useEffect(() => {
    if (!socialProvider || socialPollToken) return
    const toastId = toast.info(
      socialProvider === 'steam'
        ? t('auth.steam.waiting')
        : t('auth.finishSocial', {
            action: t(isLogin ? 'auth.finishSigningIn' : 'auth.finishCreatingAccount'),
            provider: socialProviderLabel(socialProvider)
          }),
      { autoClose: false, toastId: 'auth-social-status' }
    )
    return () => toast.dismiss(toastId)
  }, [isLogin, socialPollToken, socialProvider, t])

  useEffect(() => {
    void loadIcafeBranch()
  }, [loadIcafeBranch])

  useEffect(() => {
    if (restoreStarted.current) return
    restoreStarted.current = true
    void restore()
  }, [restore])

  useEffect(() => {
    if (!session || gameSettingsLoadStarted.current) return
    gameSettingsLoadStarted.current = true
    void loadGameSettings()
  }, [loadGameSettings, session])

  useEffect(() => {
    if (import.meta.env.DEV && !session) resetOnboarding()
  }, [resetOnboarding, session])

  useEffect(() => {
    if (
      (status === 'authenticated' || status === 'changing_username') &&
      session &&
      !hasMaximized.current
    ) {
      hasMaximized.current = true
      void window.api.window.maximize()
      return
    }

    if ((status !== 'authenticated' && status !== 'changing_username') || !session) {
      hasMaximized.current = false
    }
  }, [session, status])

  useEffect(() => {
    if (socialPollToken && socialProvider) {
      void window.api.window.focus()
    }
  }, [socialPollToken, socialProvider])

  useEffect(() => {
    if (bgmVolume > 0) lastAudibleVolume.current = bgmVolume
  }, [bgmVolume])

  if (
    session &&
    session.player.requiresUsernameSetup &&
    (status === 'authenticated' || status === 'changing_username' || status === 'logging_out')
  ) {
    return <UsernameSetupPage />
  }

  if (
    (status === 'authenticated' || status === 'changing_username' || status === 'logging_out') &&
    session
  ) {
    if (webRuntime && !brandingResolved) return (
      <main className="fixed inset-0 flex items-center justify-center bg-neutral-950" role="status" aria-label={t('webHelper.checking')}>
        <LoaderCircle className="size-8 animate-spin text-sky-400" aria-hidden="true" />
      </main>
    )
    if (webRuntime && !hideNativeHelperSetup && (helperAccountId !== session.player.id || helperOnboardingOpen)) {
      return <WebHelperOnboardingPage />
    }
    if (webRuntime && !hideNativeHelperSetup && cs13Key && helperAccountId === session.player.id &&
        (helperStatus === 'rust' || helperStatus === 'electron') &&
        dismissedCs13 !== cs13Key && localStorage.getItem(cs13Key) !== 'done') {
      return <SetupCard title="Install CS 1.3 mod files?" eyebrow="Optional game setup" description="Counter-Strike 1.3" logo={<PartnerLogo className="size-full" />}>
        <Cs13ModSetup finish={() => { setDismissedCs13(cs13Key); localStorage.setItem(cs13Key, 'done') }} />
      </SetupCard>
    }
    if (!gameSettingsLoaded) {
      return (
        <SetupCard
          eyebrow="Client setup"
          title="Checking your game"
          description="Finding your Counter-Strike installation and loading your launcher preferences."
        >
          <div className="flex items-center gap-3 text-sm text-sky-300" role="status">
            <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
            Detecting installation…
          </div>
          <div
            className="setup-loading-track mt-5 h-1 overflow-hidden bg-white/10"
            aria-hidden="true"
          >
            <span className="setup-loading-bar block h-full w-1/3 bg-sky-400" />
          </div>
        </SetupCard>
      )
    }
    if (!webRuntime && showOnboarding) {
      return <OnboardingPage />
    }
    // Once Counter-Strike is running, unmount the lobby entirely. The lobby
    // owns the animated Three.js party scene and several chat/social surfaces;
    // keeping them mounted competes with the game for GPU and memory.
    const gameStarted = queueStatus === 'server_ready' && !gameExited && !requiresGameSetup
    return gameStarted ? (
      <MatchLauncherPage />
    ) : (
      <>
        <LobbyPage />
        <CommunityTransferDialog />
      </>
    )
  }

  if (status === 'restoring' || partnerSignInOnly) {
    return (
      <main
        className="fixed inset-0 flex h-screen w-screen items-center justify-center bg-neutral-950"
        aria-label={t(partnerSignInOnly ? 'partnerLogin.loading' : 'auth.restoring')}
        role="status"
      >
        <LoaderCircle className="size-8 animate-spin text-sky-400" aria-hidden="true" />
      </main>
    )
  }

  if (socialPollToken && socialProvider) {
    return (
      <SetupCard
        eyebrow={socialPasswordRequired ? 'Account verification' : 'Account setup'}
        title={socialPasswordRequired ? 'Confirm your account' : 'Add your email'}
        description={
          socialProvider === 'steam'
            ? t(socialPasswordRequired ? 'auth.steam.confirm' : 'auth.steam.email')
            : socialPasswordRequired
              ? `An account already uses this email. Enter its password to connect ${socialProviderLabel(socialProvider)} and sign in.`
              : `${socialProviderLabel(socialProvider)} did not share an email address. Add one to create your 1.6 Competitive account. You’ll choose your username next.`
        }
        className="max-w-md"
      >
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault()
            void (socialPasswordRequired ? submitSocialPassword() : submitSocialEmail())
          }}
        >
          <TextField
            id="social-email"
            label={t('auth.email')}
            type="email"
            value={email}
            maxLength={254}
            autoComplete="email"
            autoFocus
            disabled={isSubmitting || socialPasswordRequired}
            placeholder="player@example.com"
            hint={
              socialPasswordRequired
                ? 'This email came from the existing account and cannot be changed here.'
                : 'We use this to secure and identify your account.'
            }
            className="placeholder:text-neutral-300 focus:border-sky-400/70 focus:ring-sky-400/10"
            onChange={(event) => setEmail(event.target.value)}
          />

          {socialPasswordRequired && (
            <TextField
              id="social-account-password"
              label="Account password"
              type="password"
              value={password}
              minLength={8}
              maxLength={128}
              autoComplete="current-password"
              autoFocus
              disabled={isSubmitting}
              placeholder="Enter your existing password"
              className="placeholder:text-neutral-300 focus:border-sky-400/70 focus:ring-sky-400/10"
              onChange={(event) => setPassword(event.target.value)}
            />
          )}

          <Button
            className="w-full bg-sky-400 hover:bg-sky-300 focus-visible:outline-sky-300 disabled:bg-sky-400/50"
            type="submit"
            disabled={isSubmitting}
          >
            {isSubmitting
              ? socialPasswordRequired
                ? 'Verifying…'
                : 'Checking email…'
              : socialPasswordRequired
                ? `Connect ${socialProviderLabel(socialProvider)} and sign in`
                : 'Continue'}
          </Button>
        </form>

        <Button
          className="mt-3 w-full"
          variant="ghost"
          disabled={isSubmitting}
          onClick={() => setMode('login')}
        >
          Back to login
        </Button>
      </SetupCard>
    )
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    void (socialPollToken ? submitSocialEmail() : submit())
  }

  return (
    <main className="auth-layout relative isolate grid min-h-screen grid-cols-1 overflow-hidden bg-slate-950 text-white md:grid-cols-3">
      <img
        className="absolute inset-0 -z-20 h-full w-full object-cover"
        src={operationBackground}
        alt=""
      />
      <PartnerBackground surface="login" className="absolute -z-20" />
      <div className="pointer-events-none absolute inset-0 -z-10 bg-slate-950/35" />
      {!webRuntime && (
        <div className="fixed left-6 top-6 z-20 w-80 max-w-[calc(100vw-3rem)]" aria-live="polite">
          {icafeBranch && (
            <div className="border border-sky-400/35 bg-sky-400/10 px-4 py-3 text-sm text-sky-100 backdrop-blur-sm">
              <p className="font-semibold">
                {t('auth.icafeBranch', { branch: icafeBranch.branchName })}
              </p>
              <p className="mt-1 text-xs text-sky-200">{t('auth.icafeBenefit')}</p>
            </div>
          )}
        </div>
      )}
      <div className="auth-branding flex flex-col justify-center items-center inset-0">
        <PartnerLogo className="z-10 my-6 size-32 max-w-full md:my-0 md:size-128" />

        <div className="relative mt-8 hidden min-h-[88px] flex-col items-center justify-center border border-white/10 bg-slate-950/80 px-5 py-4 text-center shadow-xl backdrop-blur-sm md:flex">
          <p className="text-sm font-bold text-white">
            {webRuntime ? 'COUNTER-STRIKE 1.6 WEB PLAY' : 'COUNTER-STRIKE 1.6 RANKED CLIENT'}
          </p>
          <PapamoWordmark
            className={showPapamoGamesLogo ? 'mt-3 text-xl' : 'absolute mt-3 text-xl'}
            hidden={!showPapamoGamesLogo}
          />
        </div>
      </div>

      <LauncherWindow
        title={resetOpen ? t('auth.reset.open') : isLogin ? t('auth.login') : t('auth.register')}
        className="vgui-auth-window max-w-[420px]"
        onClose={webRuntime ? undefined : () => void window.api.window.exit()}
      >
        <section className="auth-panel flex items-center justify-center bg-slate-950/70 p-6 backdrop-blur-sm sm:p-10 pt-24 sm:pt-24 pb-16 md:col-span-2">
          <div className="w-full max-w-sm">
            {resetOpen ? (
              <PasswordResetPanel initialIdentifier={username} onBack={() => setResetOpen(false)} />
            ) : (
              <>
                {!isLogin && (
                  <div className="mb-8">
                    <h2 className="text-3xl font-semibold tracking-tight">
                      {t('auth.createAccount')}
                    </h2>
                    <p className="mt-2 text-sm text-neutral-500">{t('auth.registerDescription')}</p>
                  </div>
                )}

                <div
                  className="mb-6 grid grid-cols-2 bg-slate-900 p-1"
                  role="tablist"
                  aria-label={`${t('auth.login')} / ${t('auth.register')}`}
                >
                  <Button
                    variant="ghost"
                    className={isLogin ? 'bg-sky-500 text-slate-950 hover:bg-sky-400' : undefined}
                    role="tab"
                    aria-selected={isLogin}
                    disabled={isSubmitting}
                    onClick={() => setMode('login')}
                  >
                    {t('auth.login')}
                  </Button>
                  <Button
                    variant="ghost"
                    className={!isLogin ? 'bg-sky-500 text-slate-950 hover:bg-sky-400' : undefined}
                    role="tab"
                    aria-selected={!isLogin}
                    disabled={isSubmitting}
                    onClick={() => setMode('register')}
                  >
                    {t('auth.register')}
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Button
                    variant="ghost"
                    className="col-span-2 gap-2 border border-sky-400/30 bg-slate-900 text-white hover:bg-slate-800"
                    disabled={isSubmitting && socialProvider !== 'steam'}
                    onClick={() => void loginWithSocial('steam')}
                  >
                    {socialProvider === 'steam' ? (
                      <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                    ) : (
                      <SocialProviderIcon provider="steam" />
                    )}
                    {t('auth.steam.signIn')}
                  </Button>
                  <Button
                    variant="ghost"
                    className="gap-2 border border-neutral-800 bg-neutral-900/70 text-neutral-200 hover:bg-neutral-800 grow"
                    disabled={isSubmitting && socialProvider !== 'google'}
                    onClick={() => void loginWithSocial('google')}
                  >
                    {socialProvider === 'google' ? (
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <SocialProviderIcon provider="google" />
                    )}
                    Google
                  </Button>
                  <Button
                    variant="ghost"
                    className="gap-2 border border-neutral-800 bg-neutral-900/70 text-neutral-200 hover:bg-neutral-800"
                    disabled={isSubmitting && socialProvider !== 'discord'}
                    onClick={() => void loginWithSocial('discord')}
                  >
                    {socialProvider === 'discord' ? (
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <SocialProviderIcon provider="discord" />
                    )}
                    Discord
                  </Button>
                  {/* <Button
              variant="ghost"
              className="gap-2 border border-neutral-800 bg-neutral-900/70 text-neutral-200 hover:bg-neutral-800 grow"
              disabled={isSubmitting}
              onClick={() => void loginWithSocial('facebook')}
            >
              {socialProvider === 'facebook' ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <SocialProviderIcon provider="facebook" />
              )}
              Facebook
            </Button> */}
                </div>

                <div className="my-5 flex items-center gap-3" aria-hidden="true">
                  <span className="h-px flex-1 bg-neutral-800" />
                  <span className="text-xs uppercase tracking-wider text-neutral-600">or</span>
                  <span className="h-px flex-1 bg-neutral-800" />
                </div>

                <form className="grid gap-5" onSubmit={handleSubmit}>
                  <TextField
                    id="username"
                    label={t('auth.username')}
                    value={username}
                    minLength={3}
                    maxLength={32}
                    pattern="[A-Za-z0-9_]+"
                    autoComplete="username"
                    autoFocus
                    disabled={isSubmitting}
                    placeholder={isLogin ? t('auth.loginPlaceholder') : 'player_name'}
                    className="placeholder:text-neutral-300 focus:border-sky-400/70 focus:ring-sky-400/10"
                    onChange={(event) => setUsername(event.target.value)}
                  />
                  {(socialPollToken || (!isLogin && brandingResolved && !disableEmailCollection)) && (
                    <TextField
                      id="email"
                      label={t('auth.email')}
                      type="email"
                      value={email}
                      maxLength={254}
                      autoComplete="email"
                      disabled={isSubmitting}
                      placeholder="player@example.com"
                      hint={
                        socialPollToken
                          ? `${socialProvider ? socialProviderLabel(socialProvider) : 'The provider'} did not provide an email address. Add one to continue.`
                          : undefined
                      }
                      className="placeholder:text-neutral-300 focus:border-sky-400/70 focus:ring-sky-400/10"
                      onChange={(event) => setEmail(event.target.value)}
                    />
                  )}
                  {!socialPollToken && (
                    <TextField
                      id="password"
                      label={t('auth.password')}
                      type="password"
                      value={password}
                      minLength={8}
                      maxLength={128}
                      autoComplete={isLogin ? 'current-password' : 'new-password'}
                      disabled={isSubmitting}
                      placeholder={t('auth.passwordPlaceholder')}
                      className="placeholder:text-neutral-300 focus:border-sky-400/70 focus:ring-sky-400/10"
                      onChange={(event) => setPassword(event.target.value)}
                    />
                  )}

                  <Button
                    className="w-full bg-sky-400 hover:bg-sky-300 focus-visible:outline-sky-300 disabled:bg-sky-400/50"
                    type="submit"
                    disabled={isSubmitting}
                  >
                    {isSubmitting && !socialProvider
                      ? isLogin && !socialPollToken
                        ? t('auth.signingIn')
                        : `Continue with ${socialProvider ? socialProviderLabel(socialProvider) : 'social login'}`
                      : socialPollToken
                        ? `Continue with ${socialProvider ? socialProviderLabel(socialProvider) : 'social login'}`
                        : isLogin
                          ? t('auth.signIn')
                          : t('auth.createAccountButton')}
                  </Button>
                </form>

                {isLogin && !socialPollToken && (
                  <Button
                    variant="ghost"
                    className="mt-3 w-full text-sky-200"
                    disabled={isSubmitting}
                    onClick={() => setResetOpen(true)}
                  >
                    {t('auth.reset.open')}
                  </Button>
                )}

                {!webRuntime && (
                  <Button
                    className="mt-3 w-full"
                    variant="ghost"
                    disabled={isSubmitting}
                    onClick={() => void window.api.window.exit()}
                  >
                    Exit to desktop
                  </Button>
                )}
                {webRuntime && desktopUrl && (
                  <a
                    href={desktopUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 flex items-center justify-center gap-2 text-xs font-semibold tracking-wide text-sky-300 transition hover:text-sky-200 hover:underline"
                  >
                    Get the desktop app <span aria-hidden="true">↗</span>
                  </a>
                )}

                <p className="mt-5 text-center text-xs text-neutral-500">
                  <a
                    href="https://papamo.dev/privacy"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-neutral-300 hover:underline"
                  >
                    Privacy Policy
                  </a>
                  <span className="mx-2" aria-hidden="true">
                    ·
                  </span>
                  <a
                    href="https://papamo.dev/terms"
                    target="_blank"
                    rel="noreferrer"
                    className="transition-colors hover:text-neutral-300 hover:underline"
                  >
                    Terms &amp; Conditions
                  </a>
                </p>
              </>
            )}
          </div>
        </section>
      </LauncherWindow>

      <button
        type="button"
        className="fixed bottom-4 left-4 z-[80] grid size-10 place-items-center border border-white/10 bg-slate-950/90 text-neutral-300 shadow-xl backdrop-blur transition hover:bg-slate-900 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
        aria-label={bgmVolume === 0 ? 'Unmute launcher music' : 'Mute launcher music'}
        title={bgmVolume === 0 ? 'Unmute launcher music' : 'Mute launcher music'}
        onClick={() => setBgmVolume(bgmVolume === 0 ? lastAudibleVolume.current : 0)}
      >
        {bgmVolume === 0 ? (
          <VolumeX className="size-4" aria-hidden="true" />
        ) : (
          <Volume2 className="size-4" aria-hidden="true" />
        )}
      </button>
    </main>
  )
}
