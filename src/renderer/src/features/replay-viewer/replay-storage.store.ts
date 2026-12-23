import { create } from 'zustand'
import type { ReplayStoragePreference, ReplayStorageStatus } from '../../../../shared/replay-viewer'

// How long replays stay on this device: local machine state, read from and
// written to the launcher's data folder or the browser, never the account.
interface ReplayStorageState {
  status: ReplayStorageStatus | null
  saving: boolean
  load(): Promise<void>
  /** Rejects when the choice could not be saved; the shown value is then unchanged. */
  save(change: Partial<ReplayStoragePreference>): Promise<void>
}

export const useReplayStorageStore = create<ReplayStorageState>((set, get) => ({
  status: null,
  saving: false,
  async load() {
    const status = await window.api.replayViewer.storage().catch(() => null)
    if (status) set({ status })
  },
  async save(change) {
    const current = get().status
    if (!current || get().saving) return
    set({ saving: true })
    try {
      set({
        status: await window.api.replayViewer.setStorage({ ...current.preference, ...change })
      })
    } finally {
      set({ saving: false })
    }
  }
}))
