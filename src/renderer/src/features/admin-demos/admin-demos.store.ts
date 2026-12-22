import { create } from 'zustand'
import { toast } from 'react-toastify'
import type {
  AdminReviewDetail,
  AdminReviewFilters,
  AdminReviewRow,
  AdminReviewStatus
} from '../../../../shared/admin-demos'
import { translate, useLanguageStore, type TranslationKey } from '../i18n/i18n'
import { useReplayViewerStore } from '../replay-viewer/replay-viewer.store'

interface State {
  allowed: boolean
  filters: AdminReviewFilters
  rows: AdminReviewRow[]
  total: number
  totalPages: number
  loading: boolean
  selectedId: string | null
  detail: AdminReviewDetail | null
  detailLoading: boolean
  watching: string | null
  saving: boolean
  error: string
  generation: number
  reset(): void
  load(filters?: Partial<AdminReviewFilters>): Promise<void>
  select(playerId: string): Promise<void>
  /** Opens the recording in the in-app replay viewer, following the reviewed player. */
  watch(recordingId: string, matchId: string): Promise<void>
  /** Opens the recording in the administrator's own Counter-Strike. */
  openInGame(recordingId: string): Promise<void>
  decide(status: AdminReviewStatus, note: string): Promise<boolean>
  reverseBan(note: string): Promise<boolean>
}

const defaultFilters: AdminReviewFilters = {
  page: 1,
  scoredOnly: true,
  showCleared: false,
  search: ''
}
const t = (key: TranslationKey): string => translate(useLanguageStore.getState().language, key)
const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error))

/** Runs one admin action behind a pending toast that resolves to success or a stated failure. */
async function withToast(
  pending: TranslationKey,
  success: TranslationKey,
  failure: TranslationKey,
  action: () => Promise<void>
) {
  const id = toast.loading(t(pending), {
    style: { borderRadius: 0 },
    closeButton: false,
    closeOnClick: false
  })
  try {
    await action()
    toast.update(id, {
      render: t(success),
      type: 'success',
      isLoading: false,
      autoClose: 5000,
      closeButton: true
    })
    return true
  } catch (error) {
    console.warn('[AdminReview] action failed', error)
    toast.update(id, {
      render: `${t(failure)} ${reason(error)}`,
      type: 'error',
      isLoading: false,
      autoClose: 10000,
      closeButton: true
    })
    return false
  }
}

export const useAdminDemosStore = create<State>((set, get) => ({
  allowed: false,
  filters: defaultFilters,
  rows: [],
  total: 0,
  totalPages: 1,
  loading: false,
  selectedId: null,
  detail: null,
  detailLoading: false,
  watching: null,
  saving: false,
  error: '',
  generation: 0,
  reset: () =>
    set({
      allowed: false,
      filters: defaultFilters,
      rows: [],
      selectedId: null,
      detail: null,
      error: '',
      watching: null,
      saving: false,
      generation: get().generation + 1
    }),
  load: async (changes = {}) => {
    const api = window.api.adminDemos
    if (!api?.reviewList) return
    const generation = get().generation
    const filters = { ...get().filters, ...changes }
    set({ loading: true, error: '', filters })
    try {
      const data = await api.reviewList(filters)
      if (generation !== get().generation) return
      set({
        allowed: !!data,
        rows: data?.players ?? [],
        total: data?.total ?? 0,
        totalPages: data?.totalPages ?? 1
      })
      // Keep the open case when it is still listed; otherwise open the first one.
      const selected = get().selectedId
      const next = data?.players.find((row) => row.id === selected) ?? data?.players[0]
      if (next && next.id !== selected) void get().select(next.id)
      if (!next) set({ selectedId: null, detail: null })
    } catch (error) {
      if (generation === get().generation)
        set({ error: `${t('adminReview.loadError')} ${reason(error)}` })
    } finally {
      if (generation === get().generation) set({ loading: false })
    }
  },
  select: async (playerId) => {
    const api = window.api.adminDemos
    if (!api?.reviewDetail) return
    const generation = get().generation
    set({ selectedId: playerId, detailLoading: true, error: '' })
    try {
      const detail = await api.reviewDetail(playerId)
      if (generation === get().generation && get().selectedId === playerId) set({ detail })
    } catch (error) {
      if (generation === get().generation && get().selectedId === playerId)
        set({ detail: null, error: `${t('adminReview.detailError')} ${reason(error)}` })
    } finally {
      if (generation === get().generation && get().selectedId === playerId)
        set({ detailLoading: false })
    }
  },
  watch: async (recordingId, matchId) => {
    if (!window.api.adminDemos || get().watching) return
    const detail = get().detail
    const name = detail?.player.username
    // Rounds players reported in this match become flags on the replay's timeline.
    const reports = (detail?.reports ?? [])
      .filter((report) => report.matchId === matchId && report.round > 0)
      .map((report) => ({
        round: report.round,
        player: report.reporterUsername,
        reason: report.reason.replaceAll('_', ' ')
      }))
    set({ watching: recordingId })
    try {
      // The viewer shows its own pending, success and failure toasts.
      await useReplayViewerStore.getState().open(matchId, name ? [name] : [], recordingId, reports)
    } finally {
      set({ watching: null })
    }
  },
  openInGame: async (recordingId) => {
    const api = window.api.adminDemos
    if (!api || get().watching) return
    set({ watching: recordingId })
    try {
      await withToast(
        'adminReview.demoPreparing',
        'adminReview.demoOpened',
        'adminReview.demoError',
        () => api.watch(recordingId)
      )
    } finally {
      set({ watching: null })
    }
  },
  decide: async (status, note) => {
    const api = window.api.adminDemos
    const playerId = get().selectedId
    if (!api?.decide || !playerId || get().saving) return false
    set({ saving: true })
    const success: TranslationKey =
      status === 'CHEATING'
        ? 'adminReview.savedCheating'
        : status === 'CLEARED'
          ? 'adminReview.savedCleared'
          : 'adminReview.savedWatch'
    try {
      const saved = await withToast('adminReview.saving', success, 'adminReview.saveError', () =>
        api.decide(playerId, status, note)
      )
      if (saved) await Promise.all([get().select(playerId), get().load()])
      return saved
    } finally {
      set({ saving: false })
    }
  },
  reverseBan: async (note) => {
    const api = window.api.adminDemos
    const playerId = get().selectedId
    if (!api?.reverseBan || !playerId || get().saving) return false
    set({ saving: true })
    try {
      const reversed = await withToast(
        'adminReview.reversing',
        'adminReview.reversed',
        'adminReview.reverseError',
        () => api.reverseBan(playerId, note)
      )
      if (reversed) await get().select(playerId)
      return reversed
    } finally {
      set({ saving: false })
    }
  }
}))
