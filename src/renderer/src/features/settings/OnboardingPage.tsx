import { InstallationSummary } from './InstallationSummary'
import { useLauncherThemeStore } from './launcher-theme.store'
import { LauncherThemeSetting } from './LauncherThemeSetting'
import { LegacyGameSettings } from './LegacyGameSettings'
import { useLegacyGameStore } from './legacy-game.store'
import { CommunityTransferPrompt } from '../partner-branding/CommunityTransferPrompt'
import { useCommunityMembershipStore } from '../partner-branding/community-membership.store'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { useTranslation } from '../i18n/i18n'
import {
  CheckCircle2,
  Download,
  FolderOpen,
  Gamepad2,
  Gift,
  LoaderCircle,
  Settings2,
  ShieldCheck
} from 'lucide-react'
import { useEffect, useState, type JSX } from 'react'
import { Button } from '../../components/ui/Button'
import { ChoiceCard } from '../../components/ui/ChoiceCard'
import { SetupCard } from '../../components/ui/SetupCard'
import { Slideshow } from '../../components/ui/Slideshow'
import pNextGameplay from '../../assets/pnextclient/gameplay.webp'
import pNextRadar from '../../assets/pnextclient/hud-radar.webp'
import pNextCrosshair from '../../assets/pnextclient/crosshair.webp'
import { TextField } from '../../components/ui/TextField'
import { useAuthStore } from '../auth/auth.store'
import emailCopy from '../auth/email-copy.json'
import { deferEmail, useEmailStore } from '../auth/email.store'
import { VerifyForm } from '../auth/EmailPrompt'
import { useNavigationStore } from '../navigation/navigation.store'
import { useGameSettingsStore } from './game-settings.store'
import { GoldsrcSettings } from './GoldsrcSettings'
import { useOnboardingStore } from './onboarding.store'
import { useReferralStore } from './referral.store'

const clientLabel = {
  steam: 'Steam CS 1.6',
  nextclient: 'NextClient for CS 1.6',
  standalone: 'Standalone CS 1.6'
} as const

export function OnboardingPage(): JSX.Element {
  const { t, language } = useTranslation()
  const emailText = emailCopy[language]
  const emailOwner = useEmailStore((state) => state.owner)
  const emailData = useEmailStore((state) => state.data)
  const emailPending = useEmailStore((state) => state.open && !!state.data)
  const emailBusy = useEmailStore((state) => state.busy)
  const transfer = useCommunityMembershipStore((state) => state.pending)
  const transferAccount = useCommunityMembershipStore((state) => state.accountId)
  const transferLoading = useCommunityMembershipStore((state) => state.loading)
  const transferBusy = useCommunityMembershipStore((state) => state.deciding)
  const games = useOnboardingStore((s) => s.games)
  const toggleGame = useOnboardingStore((s) => s.toggleGame)
  const priorityGame = useOnboardingStore((s) => s.priorityGame)
  const setPriorityGame = useOnboardingStore((s) => s.setPriorityGame)
  const wantsCs13 = useOnboardingStore((state) => state.wantsCs13)
  const legacyProfile = useLegacyGameStore((state) => state.profile)
  const legacyStatus = useLegacyGameStore((state) => state.status)
  const step = useOnboardingStore((state) => state.step)
  const mode = useOnboardingStore((state) => state.mode)
  const setStep = useOnboardingStore((state) => state.setStep)
  const setMode = useOnboardingStore((state) => state.setMode)
  const completionPhase = useOnboardingStore((state) => state.completionPhase)
  const beginFinish = useOnboardingStore((state) => state.beginFinish)
  const finishFailed = useOnboardingStore((state) => state.finishFailed)
  const finishSucceeded = useOnboardingStore((state) => state.finishSucceeded)
  const resetOnboarding = useOnboardingStore((state) => state.reset)
  const playerId = useAuthStore((state) => state.session?.player.id)
  const refreshSession = useAuthStore((state) => state.refreshSession)
  const navigate = useNavigationStore((state) => state.navigate)
  const referralPlayerId = useReferralStore((state) => state.playerId)
  const referralStatus = useReferralStore((state) => state.status)
  const referralClaimed = useReferralStore((state) => state.claimed)
  const referralError = useReferralStore((state) => state.error)
  const loadReferral = useReferralStore((state) => state.load)
  const claimReferral = useReferralStore((state) => state.claim)
  const [referralInput, setReferralInput] = useState('')
  const savedPath = useGameSettingsStore((state) => state.savedPath)
  const clientType = useGameSettingsStore((state) => state.clientType)
  const nextClientFork = useGameSettingsStore((state) => state.nextClientFork)
  // The launcher installs pNextClient; a NextClient folder the player chose keeps its own name.
  const clientName = (type: keyof typeof clientLabel): string =>
    type === 'nextclient' && nextClientFork ? 'pNextClient for CS 1.6' : clientLabel[type]
  const platform = useGameSettingsStore((state) => state.platform)
  const status = useGameSettingsStore((state) => state.status)
  const error = useGameSettingsStore((state) => state.error)
  const choose = useGameSettingsStore((state) => state.choose)
  const load = useGameSettingsStore((state) => state.load)
  const completeSetup = useGameSettingsStore((state) => state.completeSetup)
  const nextClientInstallStatus = useGameSettingsStore((state) => state.nextClientInstallStatus)
  const nextClientInstallProgress = useGameSettingsStore((state) => state.nextClientInstallProgress)
  const installNextClient = useGameSettingsStore((state) => state.installNextClient)
  const hideGameDownloads = usePartnerBrandingStore(
    (state) => state.branding?.hideGameDownloads === true
  )
  const cancelNextClientDetection = useGameSettingsStore((state) => state.cancelNextClientDetection)
  const busy = status !== 'idle' || completionPhase === 'finishing'
  const nextClientBusy = [
    'checking_source',
    'downloading',
    'extracting',
    'launching',
    'detecting'
  ].includes(nextClientInstallStatus)
  const referralBusy = referralStatus === 'loading' || referralStatus === 'claiming'
  const referralChecking =
    !!playerId &&
    (referralPlayerId !== playerId || referralStatus === 'idle' || referralStatus === 'loading')
  const referralAlreadyUsed =
    referralPlayerId === playerId && referralStatus === 'ready' && referralClaimed

  useEffect(() => {
    resetOnboarding()
  }, [playerId, resetOnboarding])

  useEffect(() => () => cancelNextClientDetection(), [cancelNextClientDetection])

  // Email verification is a setup step here, so its dialog waits until setup closes.
  useEffect(() => {
    useEmailStore.setState({ inline: true })
    return () => useEmailStore.setState({ inline: false })
  }, [])

  useEffect(() => {
    let current = true
    void window.api.legacyGame
      .preferredGame?.()
      .then((game) => {
        if (current && game) setPriorityGame(game)
      })
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [setPriorityGame])

  useEffect(() => {
    if (!playerId) return
    if (referralPlayerId !== playerId || referralStatus === 'idle') void loadReferral(playerId)
  }, [loadReferral, playerId, referralPlayerId, referralStatus])

  useEffect(() => {
    if (step === 'referral' && referralAlreadyUsed) setStep('review')
  }, [referralAlreadyUsed, setStep, step])

  const installationReady =
    !!games &&
    (games === 'cs13' || !!savedPath) &&
    (games === 'cs16' || !!legacyProfile.installation)
  const titles = {
    games: t('gameSetup.title'),
    installation: 'Set up Counter-Strike',
    legacy: t('legacy.title'),
    appearance: t('theme.title'),
    preferences: 'Make it yours',
    email: emailData?.verified
      ? emailData.googleReward
        ? emailText.googleReward
        : emailText.prefs
      : emailText.title,
    referral: 'Have a referral code?',
    community: t('community.title'),
    review: 'Ready to play'
  }
  const descriptions = {
    games: t('gameSetup.description'),
    installation:
      platform === 'darwin'
        ? 'Choose your Steam library or cstrike folder. The launcher will install Xash3D and use your existing game files.'
        : t('gameSetup.installation16'),
    legacy: t('gameSetup.installation13'),
    appearance: t('theme.description'),
    preferences:
      'Choose how much of the 1.6 Competitive experience to enable. You can change features later in Settings.',
    email: emailData?.verified ? '' : emailText.reward,
    referral:
      'If a friend invited you, enter their code once. You both receive rewards. You can also skip this step.',
    community: t('community.transferDescription'),
    review: 'Review your choices, then enter the launcher.'
  }

  const finish = async (): Promise<void> => {
    beginFinish()
    if (await completeSetup(mode)) {
      navigate('lobby')
      finishSucceeded()
    } else {
      finishFailed()
    }
  }

  const applyReferral = async (): Promise<void> => {
    if (await claimReferral(referralInput.trim().toUpperCase())) {
      void refreshSession()
      setStep('review')
    }
  }

  const hasTransfer = !!transfer && transferAccount === playerId
  const steps = [
    'games',
    ...(games !== 'cs13' ? ['installation' as const] : []),
    ...(games !== 'cs16' ? ['legacy' as const] : []),
    'appearance',
    'preferences',
    ...(emailPending || step === 'email' ? ['email' as const] : []),
    ...(hasTransfer || step === 'community' ? ['community' as const] : []),
    ...(referralAlreadyUsed ? [] : ['referral' as const]),
    'review'
  ] as const
  const stepNumber = steps.indexOf(step) + 1
  const afterEmail = hasTransfer ? 'community' : referralAlreadyUsed ? 'review' : 'referral'
  const afterPreferences = emailPending ? 'email' : afterEmail
  const leaveEmail = (): void => {
    if (useOnboardingStore.getState().step === 'email') setStep(afterEmail)
  }
  useEffect(() => {
    if (step === 'review' && hasTransfer) setStep('community')
    if (
      step === 'community' &&
      !hasTransfer &&
      transferAccount === playerId &&
      !transferLoading &&
      !transferBusy
    )
      setStep(referralAlreadyUsed ? 'review' : 'referral')
  }, [
    hasTransfer,
    setStep,
    step,
    transferAccount,
    playerId,
    transferLoading,
    transferBusy,
    referralAlreadyUsed
  ])

  return (
    <SetupCard
      eyebrow={`Client setup · ${stepNumber} of ${steps.length}`}
      title={completionPhase === 'success' ? "You're all set" : titles[step]}
      description={
        completionPhase === 'success'
          ? 'Your setup is saved. Entering the launcher now.'
          : descriptions[step]
      }
      className="max-w-xl"
      contentKey={completionPhase === 'success' ? 'success' : step}
      footer={
        <p className="text-center text-xs leading-5 text-neutral-500">
          Your personal Counter-Strike settings stay yours.
        </p>
      }
    >
      <div
        className="mb-7 flex gap-2"
        aria-label={`Setup progress: step ${stepNumber} of ${steps.length}`}
      >
        {steps.map((item, index) => (
          <span
            key={item}
            className={`setup-progress h-1 flex-1 ${index < stepNumber ? 'setup-progress-active bg-sky-400' : 'bg-white/10'}`}
          />
        ))}
      </div>

      {completionPhase === 'success' ? (
        <div className="setup-success grid min-h-80 place-items-center text-center" role="status">
          <div>
            <span className="mx-auto grid size-20 place-items-center rounded-full border border-emerald-300/40 bg-emerald-400/10 text-emerald-300">
              <CheckCircle2 className="size-10" aria-hidden="true" />
            </span>
            <p className="mt-5 text-sm text-neutral-300">Preparing your lobby…</p>
          </div>
        </div>
      ) : (
        <>
          <div key={step} className="setup-step-enter min-h-80">
            {step === 'installation' && (
              <div className="space-y-4">
                <InstallationSummary
                  title={clientType ? clientName(clientType) : 'No installation selected'}
                  detail={savedPath && clientType === 'nextclient' && nextClientFork ? t('nextInstall.managed') : undefined}
                  path={savedPath ?? 'Steam CS 1.6 is recommended. Select the folder containing your game.'}
                  selected={!!savedPath}
                />

                <Button
                  variant="secondary"
                  className="w-full gap-2"
                  disabled={busy || nextClientBusy}
                  onClick={() => void choose()}
                >
                  {busy ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FolderOpen className="size-4" aria-hidden="true" />
                  )}
                  {platform === 'darwin' && status === 'saving'
                    ? 'Preparing Xash3D…'
                    : savedPath
                      ? 'Choose a different installation'
                      : 'Choose installation folder'}
                </Button>

                {!hideGameDownloads && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="border border-white/10 bg-white/2 p-4">
                      <p className="text-sm font-semibold">
                        Steam CS 1.6{' '}
                        <span className="ml-1 text-[10px] font-bold tracking-wide text-sky-300 uppercase">
                          Recommended
                        </span>
                      </p>
                      <p className="mt-1 text-xs leading-5 text-neutral-400">
                        Own the game on Steam, then select its Half-Life folder.
                      </p>
                      <Button
                        variant="ghost"
                        className="mt-3 h-8 gap-2 px-0 text-sky-300"
                        onClick={() => void window.api.window.openCounterStrikeSteamStore()}
                      >
                        <Download className="size-4" aria-hidden="true" /> Open Steam store
                      </Button>
                    </div>
                    {platform === 'win32' && !(clientType === 'nextclient' && savedPath) && (
                      <div className="border border-white/10 bg-white/2 p-4">
                        <Slideshow
                          className="mb-3"
                          label={t('nextInstall.slides')}
                          previousLabel={t('nextInstall.slidePrevious')}
                          nextLabel={t('nextInstall.slideNext')}
                          showLabel={(number) => t('nextInstall.slideShow', { number })}
                          slides={[
                            { src: pNextGameplay, caption: t('nextInstall.slideGameplay') },
                            { src: pNextRadar, caption: t('nextInstall.slideRadar') },
                            { src: pNextCrosshair, caption: t('nextInstall.slideCrosshair') }
                          ]}
                        />
                        <p className="text-sm font-semibold">
                          pNextClient{' '}
                          <span className="ml-1 text-[10px] font-bold tracking-wide text-neutral-400 uppercase">
                            Windows only
                          </span>
                        </p>
                        <p className="mt-1 text-xs leading-5 text-neutral-400">
                          {t('nextInstall.help')}
                        </p>
                        <Button
                          variant="ghost"
                          className="mt-3 h-8 gap-2 px-0 text-sky-300"
                          disabled={busy || nextClientBusy || nextClientInstallStatus === 'waiting'}
                          onClick={() => void installNextClient()}
                        >
                          {nextClientBusy ? (
                            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Download className="size-4" aria-hidden="true" />
                          )}
                          {t(nextClientInstallStatus === 'error' ? 'nextInstall.retry' : 'nextInstall.action')}
                        </Button>
                        <div
                          className="mt-2 min-h-10 text-xs leading-5 text-neutral-400"
                          role="status"
                        >
                          {nextClientInstallStatus === 'downloading' && (
                            <span>
                              {t('nextInstall.downloading')}
                              {nextClientInstallProgress?.totalBytes
                                ? ` · ${Math.round((nextClientInstallProgress.downloadedBytes / nextClientInstallProgress.totalBytes) * 100)}%`
                                : '…'}
                            </span>
                          )}
                          {nextClientInstallStatus === 'checking_source' && t('nextInstall.preparing')}
                          {nextClientInstallStatus === 'extracting' && t('nextInstall.extracting')}
                          {['launching', 'waiting', 'detecting'].includes(nextClientInstallStatus) &&
                            t('nextInstall.pending')}
                          {nextClientInstallStatus === 'error' && (
                            <span className="text-red-400">{t('nextInstall.failed')}</span>
                          )}
                        </div>
                        <div className="mt-2 h-1 overflow-hidden bg-white/10" aria-hidden="true">
                          <div
                            className="h-full bg-sky-400 transition-[width] duration-200"
                            style={{
                              width:
                                nextClientInstallProgress?.phase === 'downloading' &&
                                nextClientInstallProgress.totalBytes
                                  ? `${Math.min(100, (nextClientInstallProgress.downloadedBytes / nextClientInstallProgress.totalBytes) * 100)}%`
                                  : [
                                        'extracting',
                                        'launching',
                                        'waiting',
                                        'detecting',
                                        'ready'
                                      ].includes(nextClientInstallStatus)
                                    ? '100%'
                                    : '0%'
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {step === 'games' && (
              <div className="space-y-3">
                {(priorityGame === 'cs13'
                  ? (['cs13', 'cs16', 'both'] as const)
                  : (['cs16', 'cs13', 'both'] as const)
                ).map((game) => (
                  <ChoiceCard
                    key={game}
                    title={
                      game === 'both'
                        ? t('gameSetup.both')
                        : `Counter-Strike ${game === 'cs13' ? '1.3' : '1.6'}`
                    }
                    description={t('gameSetup.later')}
                    icon={<Gamepad2 className="size-5" aria-hidden />}
                    selected={games === 'both' || games === game}
                    onClick={() => toggleGame(game)}
                  />
                ))}
              </div>
            )}
            {step === 'legacy' && <LegacyGameSettings embedded showLaunch={false} />}
            {step === 'appearance' && <LauncherThemeSetting onboarding />}
            {step === 'preferences' && (
              <div className="space-y-3">
                <ChoiceCard
                  title="Recommended Setup"
                  badge="Recommended"
                  description="Enable the competitive HUD, cosmetics, and fast weapon switching. Personal settings stay untouched."
                  icon={<ShieldCheck className="size-5" aria-hidden="true" />}
                  selected={mode === 'recommended'}
                  onClick={() => setMode('recommended')}
                />
                <ChoiceCard
                  title="Custom Setup"
                  description="Keep optional launcher features off for now. Enable them individually in Settings when you want them."
                  icon={<Settings2 className="size-5" aria-hidden="true" />}
                  selected={mode === 'custom'}
                  onClick={() => setMode('custom')}
                />
                <GoldsrcSettings />
              </div>
            )}

            {step === 'email' && emailData && (
              <VerifyForm
                key={emailOwner}
                owner={emailOwner}
                initialEmail={emailData.email ?? ''}
                onDone={leaveEmail}
              />
            )}
            {step === 'community' && (
              <CommunityTransferPrompt
                onAnswered={() => setStep(referralAlreadyUsed ? 'review' : 'referral')}
              />
            )}
            {step === 'referral' && (
              <div className="space-y-5">
                <div className="flex items-start gap-3 border border-sky-400/20 bg-sky-400/5 p-4">
                  <span className="grid size-10 shrink-0 place-items-center bg-sky-400/10 text-sky-300">
                    <Gift className="size-5" aria-hidden="true" />
                  </span>
                  <p className="text-sm leading-6 text-neutral-300">
                    Invite friends later using your own code in Settings.
                  </p>
                </div>
                {referralClaimed ? (
                  <div className="flex items-center gap-3 border border-emerald-300/25 bg-emerald-400/5 p-4 text-sm text-emerald-300">
                    <CheckCircle2 className="size-5" aria-hidden="true" /> Referral code already
                    used on this account.
                  </div>
                ) : (
                  <TextField
                    id="onboarding-referral-code"
                    label="Referral code (optional)"
                    value={referralInput}
                    maxLength={14}
                    autoComplete="off"
                    placeholder="R-XXXXXXXXXXXX"
                    disabled={referralStatus === 'loading' || referralStatus === 'claiming'}
                    onChange={(event) => setReferralInput(event.target.value.toUpperCase())}
                  />
                )}
              </div>
            )}

            {step === 'review' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 border border-white/10 bg-white/3 p-4">
                  <span className="text-sm text-neutral-400">Game client</span>
                  <span className="text-right text-sm font-semibold">
                    {games === 'cs13'
                      ? 'Counter-Strike 1.3'
                      : games === 'both'
                        ? t('gameSetup.both')
                        : clientType
                          ? clientName(clientType)
                          : 'Counter-Strike 1.6'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 border border-white/10 bg-white/3 p-4">
                  <span className="text-sm text-neutral-400">Setup preference</span>
                  <span className="text-right text-sm font-semibold">
                    {mode === 'recommended' ? 'Recommended Setup' : 'Custom Setup'}
                  </span>
                </div>
                <p className="px-1 text-xs leading-5 text-neutral-400">
                  Required match files are checked before each game launches. You can change the
                  installation and features in Settings later.
                </p>
              </div>
            )}
          </div>

          <div
            className="mt-6 flex h-12 items-start gap-2 overflow-y-auto text-sm"
            aria-live="polite"
          >
            {(step === 'referral' ? referralError : error) ? (
              <p className="text-red-400">{step === 'referral' ? referralError : error}</p>
            ) : status === 'loading' ? (
              <p className="flex items-center gap-2 text-sky-300">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> Detecting
                Counter-Strike…
              </p>
            ) : status === 'choosing' ? (
              <p className="flex items-center gap-2 text-sky-300">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> Waiting for a
                folder…
              </p>
            ) : status === 'saving' || completionPhase === 'finishing' ? (
              <p className="flex items-center gap-2 text-sky-300">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />{' '}
                {step === 'review' ? 'Saving your setup…' : 'Checking installation…'}
              </p>
            ) : (referralBusy && step === 'referral') ||
              (referralChecking && step === 'preferences') ? (
              <p className="flex items-center gap-2 text-sky-300">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />{' '}
                {referralStatus === 'claiming'
                  ? 'Applying referral code…'
                  : 'Checking referral status…'}
              </p>
            ) : step === 'installation' && savedPath ? (
              <p className="flex items-center gap-2 text-emerald-300">
                <CheckCircle2 className="size-4" aria-hidden="true" /> Installation selected
              </p>
            ) : null}
          </div>

          <div className="mt-3 flex gap-3">
            {step !== 'games' && (
              <Button
                variant="ghost"
                className="w-28 border border-white/10"
                disabled={busy || referralBusy || transferBusy || (step === 'email' && emailBusy)}
                onClick={() => setStep(steps[Math.max(0, steps.indexOf(step) - 1)])}
              >
                {t('gameSetup.back')}
              </Button>
            )}
            {step === 'games' ? (
              <Button
                className="flex-1"
                disabled={!games}
                onClick={() => setStep(games === 'cs13' ? 'legacy' : 'installation')}
              >
                {t('legacy.continue')}
              </Button>
            ) : step === 'installation' ? (
              <Button
                className="w-full bg-sky-400 hover:bg-sky-300"
                disabled={
                  !savedPath || busy || nextClientBusy || nextClientInstallStatus === 'waiting'
                }
                onClick={() => setStep(games === 'both' ? 'legacy' : 'appearance')}
              >
                Continue
              </Button>
            ) : step === 'legacy' ? (
              <Button
                className="flex-1 bg-sky-400 hover:bg-sky-300"
                disabled={
                  busy ||
                  wantsCs13 === null ||
                  (wantsCs13 && (!legacyProfile.installation || legacyStatus !== 'idle'))
                }
                onClick={() => setStep('appearance')}
              >
                {t('legacy.continue')}
              </Button>
            ) : step === 'appearance' ? (
              <Button
                className="flex-1 bg-sky-400 hover:bg-sky-300"
                onClick={() => {
                  const appearance = useLauncherThemeStore.getState()
                  appearance.setTheme(appearance.theme)
                  setStep('preferences')
                }}
              >
                {t('legacy.continue')}
              </Button>
            ) : step === 'preferences' ? (
              <Button
                className="flex-1 gap-2 bg-sky-400 hover:bg-sky-300"
                disabled={busy || referralChecking || transferLoading}
                onClick={() => setStep(afterPreferences)}
              >
                {referralChecking ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <span className="size-4" aria-hidden="true" />
                )}
                Continue
              </Button>
            ) : step === 'email' ? (
              <Button
                variant="ghost"
                className="flex-1 border border-white/10"
                disabled={emailBusy}
                onClick={() => {
                  if (emailOwner) deferEmail(emailOwner)
                  leaveEmail()
                }}
              >
                {emailText.later}
              </Button>
            ) : step === 'community' ? null : step === 'referral' ? (
              <Button
                className="flex-1 gap-2 bg-sky-400 hover:bg-sky-300"
                disabled={busy || referralBusy || transferBusy}
                onClick={() =>
                  referralInput.trim() && !referralClaimed
                    ? void applyReferral()
                    : setStep('review')
                }
              >
                {referralStatus === 'claiming' ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <span className="size-4" aria-hidden="true" />
                )}
                {referralInput.trim() && !referralClaimed ? 'Apply code' : 'Continue'}
              </Button>
            ) : (
              <Button
                className="flex-1 gap-2 bg-sky-400 hover:bg-sky-300"
                disabled={busy || !installationReady || transferLoading || hasTransfer}
                onClick={() => void finish()}
              >
                {busy ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <span className="size-4" aria-hidden="true" />
                )}
                {t('gameSetup.enter')}
              </Button>
            )}
          </div>
          {step === 'installation' && !savedPath && (
            <Button
              variant="ghost"
              className="mt-3 w-full text-sky-300"
              disabled={busy}
              onClick={() => void load()}
            >
              Retry detection
            </Button>
          )}
          {step === 'referral' && !referralClaimed && (
            <Button
              variant="ghost"
              className="mt-3 w-full text-neutral-400"
              disabled={busy || referralBusy || transferBusy}
              onClick={() => setStep('review')}
            >
              Skip for now
            </Button>
          )}
        </>
      )}
    </SetupCard>
  )
}
