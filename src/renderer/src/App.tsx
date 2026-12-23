import { PCashTopUpModal } from './features/skins/PCashTopUp'
import { RewardInboxController } from './features/rewards/RewardInboxController'
import { ReadyCheckWarning } from './features/matchmaking/ReadyCheckWarning'
import './features/settings/launcher-theme.store'
import { MatchDetailsOverlay } from './features/profile/MatchDetailsOverlay'
import { ReplayViewer } from './features/replay-viewer/ReplayViewer'
import { ProfileOverlay } from './features/profile/ProfileOverlay'
import { CommunityMembershipController } from './features/partner-branding/CommunityMembershipController'
import { MatchAssetPreparation } from './features/matchmaking/MatchAssetPreparation'
import { DiscordLinkPrompt } from './features/auth/DiscordLinkPrompt'
import { EmailPrompt } from './features/auth/EmailPrompt'
import { AuthPage } from './features/auth/AuthPage'
import { IcafeBranchPanel } from './features/auth/IcafeBranchPanel'
import { AntiCheatMatchCancellationNotice } from './features/anticheat/AntiCheatMatchCancellationNotice'
import { DeviceBanGate } from './features/anticheat/DeviceBanGate'
import { AudioController } from './features/audio/AudioController'
import { AuthLanguageOverlay } from './features/i18n/AuthLanguageOverlay'
import { ChatTranslationInitializer } from './features/settings/ChatTranslationInitializer'
import { I18nRuntime } from './features/i18n/I18nRuntime'
import { ConnectionBanner } from './features/matchmaking/ConnectionBanner'
import { MatchAbandonNotice } from './features/matchmaking/MatchAbandonNotice'
import { UpdateBanner } from './features/updates/UpdateBanner'
import { OutdatedBanner } from './features/updates/OutdatedBanner'
import { SkinAssetSyncIndicator } from './features/skins/SkinAssetSyncIndicator'
import { ThumbnailWarmup } from './features/skins/ThumbnailWarmup'
import { SkinGiftOverlay } from './features/skins/SkinGiftOverlay'
import { VoiceChatDock } from './features/voice/VoiceChatDock'
import { PartnerThemeController } from './features/partner-branding/PartnerThemeController'
import { PartnerSessionController } from './features/partner-branding/PartnerSessionController'
import { Slide, ToastContainer } from 'react-toastify'
import { ModalToastLayer } from './components/ui/ModalToastLayer'
import 'react-toastify/dist/ReactToastify.css'
import './assets/toast.css'
import { ClassicModeSync } from './features/settings/ClassicMode'
import { useEffect } from 'react'
import { AlphaReleaseWatermark } from './components/AlphaReleaseWatermark'
import { WebHelperController } from './features/matchmaking/WebHelperController'
import { WebHelperRequiredDialog } from './features/matchmaking/WebHelperRequiredDialog'
import { HelperLaunchBlockedDialog } from './features/matchmaking/HelperLaunchBlockedDialog'
import { ModeExplainerDialog } from './features/matchmaking/ModeExplainerDialog'
import { MissedResultNotice } from './features/matchmaking/MissedResultNotice'
import { QueueWarmupNotice } from './features/matchmaking/QueueWarmupNotice'

function App({ preserveMusic = false, partnerSignInOnly = false }: {
  preserveMusic?: boolean
  partnerSignInOnly?: boolean
}): React.JSX.Element {
  useEffect(() => {
    void window.api.updater
      .rendererReady()
      .catch((error: unknown) => console.warn('[Updater] Startup confirmation failed', error))
  }, [])
  return (
    <DeviceBanGate>
      <>
        <I18nRuntime />
        <PartnerThemeController />
        <CommunityMembershipController />
        <PartnerSessionController />
        <ChatTranslationInitializer />
        <ClassicModeSync />
        <AudioController preserveMusic={preserveMusic} />
        <UpdateBanner />
        <OutdatedBanner />
        <ConnectionBanner />
        <AntiCheatMatchCancellationNotice />
        <MatchAbandonNotice />
        <ReadyCheckWarning />
        <SkinAssetSyncIndicator />
        <ThumbnailWarmup />
        <MatchAssetPreparation />
        <QueueWarmupNotice />
        <WebHelperController />
        <WebHelperRequiredDialog />
        <HelperLaunchBlockedDialog />
        <ModeExplainerDialog />
        <MissedResultNotice />
        <AlphaReleaseWatermark />
        <SkinGiftOverlay />
        <RewardInboxController />
        <VoiceChatDock />
        <AuthLanguageOverlay />
        <ModalToastLayer>
          <ToastContainer
            position="top-left"
            theme="dark"
            autoClose={3_500}
            style={{ marginTop: '4rem' }}
            transition={Slide}
            className="launcher-toast-container"
          />
        </ModalToastLayer>
        <AuthPage partnerSignInOnly={partnerSignInOnly} />
        <DiscordLinkPrompt />
        <EmailPrompt partnerOnly={partnerSignInOnly} />
        <PCashTopUpModal />
        <ProfileOverlay />
        <MatchDetailsOverlay />
        <ReplayViewer />
        <IcafeBranchPanel />
      </>
    </DeviceBanGate>
  )
}

export default App
