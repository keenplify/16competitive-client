import { create } from 'zustand'
import type { SkinAssetSyncProgress } from '../../../../shared/game-settings'

interface AssetDownloadGate {
  progress: SkinAssetSyncProgress | null
  /** The player tried to start a game while assets were still downloading. */
  waiting: boolean
  setProgress: (progress: SkinAssetSyncProgress) => void
  dismiss: () => void
}

export const useAssetDownloadGate = create<AssetDownloadGate>((set) => ({
  progress: null,
  waiting: false,
  // The wait dialog closes by itself once the download finishes or fails.
  setProgress: (progress) =>
    set((state) => ({ progress, waiting: state.waiting && progress.status === 'syncing' })),
  dismiss: () => set({ waiting: false })
}))

/**
 * Call before queueing or entering a custom room. While game assets are still
 * downloading it opens the wait dialog and returns true so the caller stops:
 * a match found mid-download would start with files missing.
 */
export function blockForAssetDownload(): boolean {
  if (useAssetDownloadGate.getState().progress?.status !== 'syncing') return false
  useAssetDownloadGate.setState({ waiting: true })
  return true
}
