import { publicLiveMatch } from './public-live-route'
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

const mobileOrTablet =
  /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent) ||
  (window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 1100)

if (mobileOrTablet && !publicLiveMatch(location.pathname)) {
  document.documentElement.classList.add('web-mobile-gate')
} else {
  if (resumeCustomGame) {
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
}
