import { isMobileWeb } from '../renderer/src/web-runtime'
import { prepareMobileWeb } from './mobile-viewport'
import { partnerWorkerPath } from './partner-runtime'
import './partner-login-capture'
import { WebApp } from './WebApp'
import './browser-api'
import { resumeCustomGame } from './browser-session'
import { useNavigationStore } from '../renderer/src/features/navigation/navigation.store'
import { useCustomGamesStore } from '../renderer/src/features/matchmaking/custom-games.store'
import '../renderer/src/features/i18n/detect-initial-language'
import '../renderer/src/assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { installDiagnosticLogCapture } from '../renderer/src/diagnostic-logs'
import { installButtonSpotlight } from '../renderer/src/button-spotlight'

if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.register(partnerWorkerPath()).catch(() => undefined)
}

prepareMobileWeb()
if (resumeCustomGame && !isMobileWeb()) {
  useCustomGamesStore.setState({ playView: 'custom', playViewManuallySelected: true })
  useNavigationStore.getState().navigate('play')
}
installDiagnosticLogCapture()
installButtonSpotlight()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WebApp />
  </StrictMode>
)
