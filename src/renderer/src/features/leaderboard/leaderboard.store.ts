import { create } from 'zustand'
import { toast } from 'react-toastify'
import type { TopMmrLeaderboard } from '../../../../shared/leaderboard'
import {
  isMmrHistoryRange,
  recentMmrHistoryRange,
  type MmrHistoryEntry,
  type MmrHistoryFile,
  type MmrHistoryRange
} from '../../../../shared/mmr-history'
import { serverClockNow } from '../../../../shared/server-clock'
import { translate, useLanguageStore, type TranslationKey } from '../i18n/i18n'

type LeaderboardStatus = 'idle' | 'loading' | 'ready' | 'error'
export type LeaderboardScope = 'global' | 'continental'
export type LeaderboardView = 'summary' | 'detailed'

interface LeaderboardState {
  leaderboard: TopMmrLeaderboard | null
  scope: LeaderboardScope
  status: LeaderboardStatus
  continentOf: string | null
  playerCountryCode: string | null
  load(continentOf?: string): Promise<void>

  /** Whether the account may see MMR history; false until the backend says so. */
  historyAllowed: boolean
  loadHistoryAccess(): Promise<void>

  view: LeaderboardView
  /** Recent MMR change of the listed players, by player id; unchanged players are absent. */
  history: Record<string, MmrHistoryEntry>
  historyStatus: LeaderboardStatus
  setView(view: LeaderboardView): void
  loadHistory(): Promise<void>

  downloadOpen: boolean
  downloadRange: MmrHistoryRange
  downloading: boolean
  openDownload(): void
  closeDownload(): void
  setDownloadRange(range: Partial<MmrHistoryRange>): void
  download(): Promise<void>
}

const t = (key: TranslationKey): string => translate(useLanguageStore.getState().language, key)

/** Hands the workbook to the browser or launcher as a normal file download. */
function saveFile(file: MmrHistoryFile): void {
  const href = URL.createObjectURL(
    new Blob([file.bytes as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
  )
  try {
    const link = document.createElement('a')
    link.href = href
    link.download = file.fileName
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(href), 60_000)
  }
}

const listedPlayerIds = (leaderboard: TopMmrLeaderboard | null): string[] => {
  if (!leaderboard) return []
  const ids = leaderboard.entries.map((entry) => entry.playerId)
  if (leaderboard.currentPlayer) ids.push(leaderboard.currentPlayer.playerId)
  return [...new Set(ids)]
}

export const useLeaderboardStore = create<LeaderboardState>((set, get) => ({
  leaderboard: null,
  scope: 'global',
  status: 'idle',
  continentOf: null,
  playerCountryCode: null,
  load: async (continentOf) => {
    if (get().status === 'loading' && get().continentOf === (continentOf ?? null)) return

    set({
      status: 'loading',
      scope: continentOf ? 'continental' : 'global',
      continentOf: continentOf ?? null
    })
    try {
      const leaderboard = await window.api.leaderboard.getTopMmr(continentOf)
      if (get().continentOf !== (continentOf ?? null)) return
      set({
        leaderboard,
        status: 'ready',
        ...(continentOf === undefined && {
          playerCountryCode: leaderboard.currentPlayer?.flagCountryCode ?? null
        })
      })
      if (get().view === 'detailed') void get().loadHistory()
    } catch (error) {
      console.error('[Leaderboard] failed to load top MMR', { continentOf, error })
      if (get().continentOf === (continentOf ?? null)) set({ status: 'error' })
    }
  },

  historyAllowed: false,
  loadHistoryAccess: async () => {
    try {
      const historyAllowed = await window.api.leaderboard.getMmrHistoryAccess()
      set(
        historyAllowed
          ? { historyAllowed }
          : { historyAllowed, view: 'summary', downloadOpen: false }
      )
    } catch (error) {
      console.warn('[Leaderboard] failed to check MMR history access', error)
      set({ historyAllowed: false, view: 'summary', downloadOpen: false })
    }
  },

  view: 'summary',
  history: {},
  historyStatus: 'idle',
  setView: (view) => {
    if (get().view === view || (view === 'detailed' && !get().historyAllowed)) return
    set({ view })
    if (view === 'detailed') void get().loadHistory()
  },
  loadHistory: async () => {
    const leaderboard = get().leaderboard
    const playerIds = listedPlayerIds(leaderboard)
    if (playerIds.length === 0) {
      set({ history: {}, historyStatus: 'ready' })
      return
    }
    set({ historyStatus: 'loading' })
    try {
      const entries = await window.api.leaderboard.getMmrHistory(
        recentMmrHistoryRange(serverClockNow()),
        playerIds
      )
      // A newer leaderboard replaced the one this was asked for.
      if (get().leaderboard !== leaderboard) return
      set({
        history: Object.fromEntries(entries.map((entry) => [entry.playerId, entry])),
        historyStatus: 'ready'
      })
    } catch (error) {
      console.error('[Leaderboard] failed to load MMR history', error)
      if (get().leaderboard === leaderboard) set({ historyStatus: 'error' })
    }
  },

  downloadOpen: false,
  downloadRange: recentMmrHistoryRange(serverClockNow()),
  downloading: false,
  openDownload: () => {
    if (!get().historyAllowed) return
    set({ downloadOpen: true, downloadRange: recentMmrHistoryRange(serverClockNow()) })
  },
  closeDownload: () => {
    if (!get().downloading) set({ downloadOpen: false })
  },
  setDownloadRange: (range) => set({ downloadRange: { ...get().downloadRange, ...range } }),
  download: async () => {
    const range = get().downloadRange
    if (get().downloading || !isMmrHistoryRange(range)) return
    set({ downloading: true })
    const id = toast.loading(t('leaderboard.history.pending'), {
      style: { borderRadius: 0 },
      closeButton: false,
      closeOnClick: false
    })
    try {
      saveFile(await window.api.leaderboard.downloadMmrHistory(range))
      set({ downloadOpen: false })
      toast.update(id, {
        render: t('leaderboard.history.success'),
        type: 'success',
        isLoading: false,
        autoClose: 5000,
        closeButton: true
      })
    } catch (error) {
      console.warn('[Leaderboard] MMR history download failed', error)
      toast.update(id, {
        render: t('leaderboard.history.failure'),
        type: 'error',
        isLoading: false,
        autoClose: 10000,
        closeButton: true
      })
    } finally {
      set({ downloading: false })
    }
  }
}))
