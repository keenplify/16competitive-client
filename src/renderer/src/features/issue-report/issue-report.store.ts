import { useAuthStore } from '../auth/auth.store'
import { useNavigationStore } from '../navigation/navigation.store'
import { useCustomGamesStore } from '../matchmaking/custom-games.store'
import { create } from 'zustand'
import { toast } from 'react-toastify'
import type { CompatibilityPreview, ReportImage } from '../../../../shared/diagnostic-logs'
import labels from '../../../../shared/issue-report-translations.json'
import { useLanguageStore } from '../i18n/i18n'
import { getRendererDiagnosticLogs } from '../../diagnostic-logs'
import { useMatchmakingStore } from '../matchmaking/matchmaking.store'
import { replayReportState } from '../replay-viewer/replay-viewer.store'
const text = (key: keyof typeof labels.en): string =>
  labels[useLanguageStore.getState().language][key]
const attachmentErrorText = (error: unknown): string => {
  const message = error instanceof Error ? error.message : ''
  return text(
    message.includes('COMPATIBILITY_UPLOAD_LIMIT')
      ? 'filesLimit'
      : message.includes('INVALID_COMPATIBILITY_FILE')
        ? 'filesInvalid'
        : 'filesError'
  )
}
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i
let generation = 0
const signedIn = (): boolean => Boolean(useAuthStore.getState().session)
const consentKey = () => {
  const id = useAuthStore.getState().session?.player.id
  return id ? 'compatibility-report-consent-v1:' + id : null
}
const rememberedConsent = (): boolean | null => {
  const key = consentKey()
  try {
    const v = key && localStorage.getItem(key)
    return v === 'yes' ? true : null
  } catch {
    return null
  }
}
type Attachment = ReportImage & { id: string }
type State = {
  open: boolean
  description: string
  /** How a signed-out player can be reached; never sent with a signed-in report. */
  contact: string
  images: Attachment[]
  compatibility: CompatibilityPreview | null
  compatibilityPreview: CompatibilityPreview | null
  consentOpen: boolean
  consentDecided: boolean
  rememberConsent: boolean
  savedConsent: boolean | null
  consentError: boolean
  consentErrorMessage: string | null
  openCompatibility: () => void
  decideCompatibility: (include: boolean) => void
  prepareCompatibility: (automatic?: boolean) => Promise<void>
  busy: boolean
  add: (files: File[]) => Promise<void>
  submit: () => Promise<void>
}
export const useIssueReport = create<State>((set, get) => ({
  open: false,
  description: '',
  contact: '',
  images: [],
  compatibility: null,
  compatibilityPreview: null,
  consentOpen: false,
  consentDecided: false,
  rememberConsent: false,
  savedConsent: null,
  consentError: false,
  consentErrorMessage: null,
  openCompatibility: () => {
    if (get().busy) return
    // A failed upload can reuse the captured bytes and report id on retry.
    if (get().consentError && get().compatibilityPreview) {
      set({ consentOpen: true })
      return
    }
    set({
      consentOpen: true,
      consentError: false,
      consentErrorMessage: null,
      compatibilityPreview: null,
      rememberConsent: rememberedConsent() !== null
    })
    void get().prepareCompatibility()
  },
  decideCompatibility: (include) => {
    if (get().busy) return
    const preview = get().compatibilityPreview
    if (include && !preview) return
    const key = consentKey()
    try {
      if (key && include) {
        if (get().rememberConsent) localStorage.setItem(key, 'yes')
        else localStorage.removeItem(key)
      }
    } catch {
      toast.error(text('error'))
      return
    }
    set({
      compatibility: include ? preview : null,
      compatibilityPreview: null,
      consentOpen: false,
      savedConsent: rememberedConsent(),
      consentDecided: true
    })
    void get().submit()
  },
  prepareCompatibility: async (automatic = false) => {
    if (get().busy) return
    const current = generation
    set({ busy: true, consentError: false, consentErrorMessage: null })
    const id = toast.loading(text('filesPreparing'))
    try {
      const match = useMatchmakingStore.getState()
      const mode = match.match?.mode ?? match.completedMatch?.mode ?? match.selectedMode
      const game = mode === 'cs13_3v3' || mode === 'cs13_1v1' ? 'cs13' : 'cs16'
      const compatibility = await window.api.diagnosticLogs.compatibility?.(game)
      if (!compatibility) throw new Error('unavailable')
      if (current !== generation) {
        toast.dismiss(id)
        return
      }
      set(automatic ? { compatibility } : { compatibilityPreview: compatibility })
      toast.update(id, {
        render: text('filesReady'),
        type: 'success',
        isLoading: false,
        autoClose: 3000
      })
    } catch (error) {
      if (current === generation)
        set({
          consentError: true,
          consentErrorMessage: attachmentErrorText(error),
          compatibility: null,
          compatibilityPreview: null
        })
      if (current === generation)
        toast.update(id, {
          render: attachmentErrorText(error),
          type: 'error',
          isLoading: false,
          autoClose: 6000
        })
      else toast.dismiss(id)
    } finally {
      if (current === generation) set({ busy: false })
    }
  },
  busy: false,
  add: async (files) => {
    if (get().busy || !files.length) return
    const current = generation
    set({ busy: true })
    const id = toast.loading(text('preparing'))
    try {
      if (
        get().images.length + files.length > 3 ||
        files.some(
          (f) =>
            !['image/png', 'image/jpeg', 'image/webp'].includes(f.type) ||
            !f.size ||
            f.size > 2 * 1024 * 1024
        )
      )
        throw new Error('invalid')
      const images = await Promise.all(
        files.map(
          (file) =>
            new Promise<Attachment>((resolve, reject) => {
              const reader = new FileReader()
              reader.onerror = () => reject(new Error('invalid'))
              reader.onload = () =>
                resolve({
                  id: crypto.randomUUID(),
                  mime: file.type as ReportImage['mime'],
                  data: String(reader.result).split(',')[1]
                })
              reader.readAsDataURL(file)
            })
        )
      )
      if (current !== generation) {
        toast.dismiss(id)
        return
      }
      set((state) => ({ images: [...state.images, ...images] }))
      toast.update(id, {
        render: text('ready'),
        type: 'success',
        isLoading: false,
        autoClose: 2500
      })
    } catch {
      if (current !== generation) {
        toast.dismiss(id)
        return
      }
      toast.update(id, {
        render: text('invalid'),
        type: 'error',
        isLoading: false,
        autoClose: 6000
      })
    } finally {
      if (current === generation) set({ busy: false })
    }
  },
  submit: async () => {
    if (get().busy || get().consentOpen) return
    if (!get().description.trim()) {
      toast.error(text('empty'))
      return
    }
    const current = generation
    // Game files are tied to an account, so a signed-out report goes without them.
    if (window.api.diagnosticLogs.compatibility && signedIn() && !get().consentDecided) {
      if (get().consentError || rememberedConsent() !== true) {
        get().openCompatibility()
        return
      }
      await get().prepareCompatibility(true)
      if (current !== generation) return
      if (!get().compatibility) {
        set({ consentOpen: true, rememberConsent: true, compatibilityPreview: null })
        return
      }
      set({ consentDecided: true })
      await get().submit()
      return
    }
    set({ busy: true })
    const id = toast.loading(text('sending'))
    try {
      const match = useMatchmakingStore.getState()
      const logs = getRendererDiagnosticLogs()
      const sync = await window.api.gameSettings.getAssetSyncStatus().catch(() => null)
      if (current !== generation) {
        toast.dismiss(id)
        return
      }
      logs.push(
        `[CatalogLoadingSnapshot] ${JSON.stringify({ page: useNavigationStore.getState().page, playView: useCustomGamesStore.getState().playView, status: sync?.status ?? 'unavailable', completedFiles: sync?.completedFiles ?? null, totalFiles: sync?.totalFiles ?? null })}`
      )
      // A report sent from the replay viewer says which demo was open and how.
      const replay = replayReportState()
      if (replay) logs.push(`[ReplayViewerState] ${JSON.stringify(replay)}`)
      const replayMatchId =
        typeof replay?.matchId === 'string' && UUID.test(replay.matchId)
          ? replay.matchId
          : undefined
      const account = signedIn()
      await window.api.diagnosticLogs.report(
        get().description.trim(),
        logs,
        account
          ? (replayMatchId ??
              match.match?.matchId ??
              match.connectionDetails?.matchId ??
              match.completedMatch?.matchId)
          : undefined,
        get().images.map(({ mime, data }) => ({ mime, data })),
        account ? get().compatibility?.id : undefined,
        account ? undefined : get().contact.trim().slice(0, 200) || undefined
      )
      if (current !== generation) {
        toast.dismiss(id)
        return
      }
      set({
        description: '',
        contact: '',
        images: [],
        compatibility: null,
        compatibilityPreview: null,
        consentError: false,
        consentErrorMessage: null,
        consentDecided: false,
        open: false
      })
      toast.update(id, { render: text('sent'), type: 'success', isLoading: false, autoClose: 4000 })
    } catch (error) {
      if (current !== generation) {
        toast.dismiss(id)
        return
      }
      const attachmentFailed = error instanceof Error && error.message.includes('COMPATIBILITY')
      if (attachmentFailed) {
        set({
          consentOpen: true,
          consentDecided: false,
          consentError: true,
          consentErrorMessage: attachmentErrorText(error),
          compatibilityPreview: error.message.includes('PREVIEW_EXPIRED')
            ? null
            : get().compatibility,
          compatibility: null
        })
      }
      toast.update(id, {
        render: attachmentFailed
          ? attachmentErrorText(error)
          : text(
              error instanceof Error && error.message.includes('INVALID_REPORT_IMAGES')
                ? 'invalid'
                : 'error'
            ),
        type: 'error',
        isLoading: false,
        autoClose: 6000
      })
    } finally {
      if (current === generation) set({ busy: false })
    }
  }
}))

useAuthStore.subscribe((state, previous) => {
  if (state.session?.player.id !== previous.session?.player.id) {
    generation++
    useIssueReport.setState({
      open: false,
      description: '',
      contact: '',
      images: [],
      compatibility: null,
      compatibilityPreview: null,
      consentOpen: false,
      savedConsent: null,
      consentDecided: false,
      rememberConsent: false,
      consentError: false,
      consentErrorMessage: null,
      busy: false
    })
  }
})

useIssueReport.subscribe((state, previous) => {
  if (state.open && !previous.open) {
    const savedConsent = rememberedConsent()
    useIssueReport.setState({
      savedConsent,
      rememberConsent: savedConsent === true,
      compatibility: null,
      compatibilityPreview: null,
      consentDecided: false,
      consentOpen: false,
      consentError: false,
      consentErrorMessage: null
    })
  }
})
