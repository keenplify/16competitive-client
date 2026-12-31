import { useMatchmakingStore } from '../matchmaking/matchmaking.store'
import { checkingGameFiles, showResourceProgress } from './asset-download-gate'
import { IssueReportForm } from '../issue-report/IssueReportForm'
import { useIssueReport } from '../issue-report/issue-report.store'
import { useReplayViewerStore } from '../replay-viewer/replay-viewer.store'
import { Clipboard } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useEffectiveLauncherTheme } from '../settings/use-effective-launcher-theme'
import type { SkinAssetSyncProgress } from '../../../../shared/game-settings'
import { isLegacyRuntimeLanguage, useLanguageStore } from '../i18n/i18n'
import { translateRuntimePortuguese } from '../i18n/ui-translations-portuguese'
import { translateRuntimeHindi } from '../i18n/ui-translations-hindi'
import { translateRuntimeSpanish } from '../i18n/ui-translations-spanish'
import { translateRuntimeSea } from '../i18n/ui-translations-sea'
import { translateRuntimeText } from '../i18n/ui-translations'
import { useNavigationStore } from '../navigation/navigation.store'
import { useCustomGamesStore } from '../matchmaking/custom-games.store'
import reportLabels from '../../../../shared/issue-report-translations.json'

type RailMode = 'expanded' | 'collapsed' | 'absent'

export function SkinAssetSyncIndicator(): React.JSX.Element | null {
  const theme = useEffectiveLauncherTheme()
  const language = useLanguageStore((state) => state.language)
  const page = useNavigationStore((state) => state.page)
  const playView = useCustomGamesStore((state) => state.playView)
  const [progress, setProgress] = useState<SkinAssetSyncProgress | null>(null)
  const matchId = useMatchmakingStore((state) => state.match?.matchId)
  const reportOpen = useIssueReport((s) => s.open)
  const replayOpen = useReplayViewerStore((s) => s.status !== 'closed')
  const [railMode, setRailMode] = useState<RailMode>('absent')

  useEffect(() => {
    let active = true
    let receivedEvent = false
    const applyProgress = (nextProgress: SkinAssetSyncProgress): void => {
      receivedEvent = true
      if (active) setProgress(checkingGameFiles() ? null : nextProgress)
    }
    const unsubscribeSettings = window.api.gameSettings.onAssetSyncProgress(applyProgress)
    const unsubscribeMatchmaking = window.api.matchmaking.onEvent((event) => {
      if (event.type === 'skin_assets_sync_progress') {
        applyProgress(event)
      }
    })
    void window.api.gameSettings
      .getAssetSyncStatus()
      .then((initial) => {
        if (!receivedEvent) applyProgress(initial)
      })
      .catch(() => undefined)
    return () => {
      active = false
      unsubscribeSettings()
      unsubscribeMatchmaking()
    }
  }, [])

  useEffect(() => {
    if (!progress) return
    if (progress.matchId && progress.matchId !== matchId) {
      showResourceProgress({ status: 'idle', completedFiles: 0, totalFiles: 0 })
      return
    }
    showResourceProgress(
      progress,
      progress.matchId
        ? () => {
            const state = useMatchmakingStore.getState()
            if (state.match?.matchId === progress.matchId) void state.reconnectGame()
          }
        : undefined
    )
  }, [matchId, progress])

  useEffect(() => {
    const translateFriendsLabel = (source: string): string => {
      if (language === 'th' || language === 'id') return translateRuntimeSea(language, source)
      if (language === 'pt') return translateRuntimePortuguese(language, source)
      if (language === 'hi') return translateRuntimeHindi(language, source)
      if (language === 'es') return translateRuntimeSpanish(language, source)
      return isLegacyRuntimeLanguage(language) ? translateRuntimeText(language, source) : source
    }
    const friendsLabel = translateFriendsLabel('Friends panel')
    const collapsedFriendsLabel = translateFriendsLabel('Expand Friends panel')
    const detectRail = (): void => {
      const rail = Array.from(document.querySelectorAll<HTMLElement>('aside[aria-label]')).find(
        (candidate) => {
          const label = candidate.getAttribute('aria-label')
          return label === friendsLabel || label === collapsedFriendsLabel
        }
      )
      if (!rail || rail.getClientRects().length === 0) {
        setRailMode('absent')
        return
      }
      setRailMode(
        rail.getAttribute('aria-label') === collapsedFriendsLabel ? 'collapsed' : 'expanded'
      )
    }

    detectRail()
    const observer = new MutationObserver(detectRail)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-label', 'class']
    })
    window.addEventListener('resize', detectRail)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', detectRail)
    }
  }, [language])

  const reportPosition =
    railMode === 'expanded'
      ? 'right-4 bottom-[calc(55vh+1rem)] md:right-[19rem] md:bottom-4'
      : railMode === 'collapsed'
        ? 'right-[3.75rem] bottom-4'
        : 'right-4 bottom-4'
  const reportPositionForPlay =
    page === 'play' && playView === 'matchmaking'
      ? railMode === 'expanded'
        ? 'right-4 bottom-24 md:right-[19rem] md:bottom-24'
        : railMode === 'collapsed'
          ? 'right-[3.75rem] bottom-24'
          : 'right-4 bottom-24'
      : reportPosition

  const renderPanels = (children: ReactNode): ReactNode =>
    theme === 'vgui2'
      ? createPortal(
          <div
            className={`fixed ${reportPositionForPlay} z-40 mb-24 flex flex-col items-end gap-2 text-xs`}
          >
            {children}
          </div>,
          document.body
        )
      : children

  return (
    <div
      className={`launcher-desktop-notices fixed ${reportPositionForPlay} z-40 flex flex-col items-end gap-2 text-xs transition-[right,bottom] duration-300`}
    >
      <button
        type="button"
        onClick={() => useIssueReport.setState({ open: true })}
        className="flex items-center gap-2  border border-cyan-300/30 bg-slate-950/90 px-3 py-2 text-cyan-100 shadow-xl backdrop-blur transition hover:bg-slate-800"
      >
        <Clipboard className="size-4" aria-hidden="true" />
        <span className="mobile:sr-only">{reportLabels[language].title}</span>
      </button>
      {renderPanels(
        <>
          {/* The replay viewer covers this corner and shows the form itself. */}
          {reportOpen && !replayOpen && <IssueReportForm />}
        </>
      )}
    </div>
  )
}
