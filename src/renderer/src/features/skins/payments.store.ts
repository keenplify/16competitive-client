import { hostedCommunityBrand } from '../partner-branding/partner-identity'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { preferredPaymentProvider, topUpMethods } from '../../../../shared/payment-preference'
import { toast } from 'react-toastify'
import { translate, useLanguageStore } from '../i18n/i18n'
import { create } from 'zustand'
import { localMinorFromAmount, usdFromPCash, type PaymentSnapshot } from '../../../../shared/payments'
import { useAuthStore } from '../auth/auth.store'

interface PaymentsState {
  customOpen: boolean
  choosePreset: (amount: string) => void
  /** Whole local currency units, for methods sold as round local amounts. */
  localAmount: string
  chooseLocalPreset: (amount: string) => void
  setLocalAmount: (amount: string) => void
  showCustom: () => void
  historyOpen: boolean
  showHistory: () => void
  hideHistory: () => void
  methodId: string
  preferredProvider: 'paymento' | 'paymongo' | 'polar'
  methodResolved: boolean
  closeDetails: () => void
  activeManualId: string | null
  senderName: string
  reference: string
  selectMethod: (methodId: string) => void
  resumeManual: (id: string) => void
  setTransferDetails: (field: 'senderName' | 'reference', value: string) => void
  manualAction: (action: 'create' | 'submit' | 'cancel') => Promise<void>
  ownerId: string | null
  open: boolean
  amount: string
  snapshot: PaymentSnapshot | null
  busy: boolean
  error: boolean
  /** The transfer reference is already claimed by another top-up. */
  referenceUsed: boolean
  initialize: (ownerId: string | null) => void
  show: () => void
  toggle: () => void
  close: () => void
  setAmount: (amount: string) => void
  load: (orderId?: string, provider?: 'paymento' | 'paymongo' | 'polar', feedback?: boolean) => Promise<void>
  create: () => Promise<void>
}

export const usePaymentsStore = create<PaymentsState>((set, get) => ({
  customOpen: false,
  choosePreset: (amount) => set({ amount, customOpen: false }),
  localAmount: '100',
  chooseLocalPreset: (localAmount) => set({ localAmount, customOpen: false }),
  setLocalAmount: (localAmount) => set({ localAmount }),
  showCustom: () => set({ customOpen: true }),
  historyOpen: false,
  showHistory: () => {
    set({ historyOpen: true })
    void get().load(undefined, undefined, true)
  },
  hideHistory: () => set({ historyOpen: false }),
  methodId: 'polar',
  preferredProvider: 'polar',
  methodResolved: false,
  closeDetails: () => set({ activeManualId: null }),
  activeManualId: null,
  senderName: '',
  reference: '',
  selectMethod: (methodId) =>
    set({
      methodId,
      methodResolved: true,
      activeManualId: null,
      senderName: '',
      reference: '',
      error: false,
      customOpen: false
    }),
  resumeManual: (id) => {
    const order = get().snapshot?.manual?.orders.find((o) => o.id === id)
    if (order)
      set({
        activeManualId: id,
        senderName: order.senderName ?? '',
        reference: order.reference ?? '',
        error: false
      })
  },
  setTransferDetails: (field, value) => set({ [field]: value }),
  async manualAction(action) {
    const { ownerId, methodId, amount, localAmount, snapshot: shown, activeManualId, senderName, reference, busy } = get()
    const method = shown?.manual?.methods.find((candidate) => candidate.id === methodId)
    const localMinor = method?.localAmounts
      ? localMinorFromAmount(localAmount, method.minorPerUsd, method.minTopUpMinor)
      : undefined
    const usd = method?.localAmounts ? 1 : usdFromPCash(amount)
    if (!ownerId || busy || (action === 'create' && (usd === null || localMinor === null))) return
    set({ busy: true, error: false, referenceUsed: false })
    const current = () =>
      get().ownerId === ownerId && useAuthStore.getState().session?.player.id === ownerId
    try {
      const order =
        action === 'create'
          ? await window.api.skins.createManualPayment(
              crypto.randomUUID(),
              methodId,
              usd!,
              localMinor ?? undefined
            )
          : action === 'submit'
            ? await window.api.skins.submitManualPayment(activeManualId!, senderName, reference)
            : await window.api.skins.cancelManualPayment(activeManualId!)
      if (current())
        set((state) => ({
          activeManualId: action === 'create' ? order.id : state.activeManualId,
          snapshot: state.snapshot
            ? {
                ...state.snapshot,
                manual: {
                  methods: state.snapshot.manual?.methods ?? [],
                  orders: [
                    order,
                    ...(state.snapshot.manual?.orders ?? []).filter((o) => o.id !== order.id)
                  ].slice(0, 10)
                }
              }
            : null
        }))
      const snapshot = await window.api.skins.payments()
      if (current()) set({ snapshot })
    } catch (error) {
      if (current()) {
        set({
          error: true,
          referenceUsed:
            error instanceof Error && error.message.includes('PAYMENT_REFERENCE_USED')
        })
        try {
          const snapshot = await window.api.skins.payments()
          if (current()) set({ snapshot })
        } catch {
          /* Preserve the previous snapshot for recovery. */
        }
      }
    } finally {
      if (current()) set({ busy: false })
    }
  },
  ownerId: null,
  open: false,
  amount: '1000',
  snapshot: null,
  busy: false,
  error: false,
  referenceUsed: false,
  initialize(ownerId) {
    if (get().ownerId === ownerId) return
    set({
      customOpen: false,
      historyOpen: false,
      methodId: 'polar',
      preferredProvider: preferredPaymentProvider(
        useAuthStore.getState().session?.player.flagCountryCode,
        Intl.DateTimeFormat().resolvedOptions().timeZone,
        navigator.languages
      ),
      methodResolved: false,
      activeManualId: null,
      senderName: '',
      reference: '',
      ownerId,
      open: false,
      snapshot: null,
      busy: false,
      error: false,
      amount: '1000'
    })
  },
  show: () => set({ open: true, methodResolved: false, historyOpen: false, activeManualId: null }),
  toggle: () =>
    set((state) => ({
      open: !state.open,
      methodResolved: false,
      historyOpen: false,
      activeManualId: null
    })),
  close: () => set({ open: false, historyOpen: false, activeManualId: null }),
  setAmount: (amount) => set({ amount }),
  async load(orderId, provider, feedback = false) {
    const ownerId = get().ownerId
    if (!ownerId || get().busy) return
    const notification = feedback
      ? toast.loading(translate(useLanguageStore.getState().language, 'payments.loading'))
      : null
    set({ busy: true, error: false })
    const current = () =>
      get().ownerId === ownerId && useAuthStore.getState().session?.player.id === ownerId
    try {
      const snapshot = orderId
        ? await window.api.skins.refreshPayment(orderId, provider)
        : await window.api.skins.payments()
      if (current())
        set((state) => {
          const brand = usePartnerBrandingStore.getState()
          const policy = brand.branding ?? brand.joinedBranding
          const options = topUpMethods(
            state.preferredProvider,
            brand.branding?.priorityPaymentMethod ?? brand.joinedBranding?.priorityPaymentMethod,
            snapshot,
            policy?.communityBrandOnly ? policy.partnerId : hostedCommunityBrand()?.id, policy?.partnerId
          )
          if (
            state.methodResolved &&
            options.some((option) => option.id === state.methodId && !option.disabled)
          )
            return { snapshot }
          return {
            snapshot,
            methodId: options.find((option) => !option.disabled)?.id ?? (policy?.communityBrandOnly ? '' : 'polar'),
            methodResolved: false
          }
        })
      if (notification !== null)
        toast.update(notification, {
          render: translate(useLanguageStore.getState().language, 'payments.updated'),
          isLoading: false,
          type: 'success',
          autoClose: 3000
        })
    } catch {
      if (notification !== null)
        toast.update(notification, {
          render: translate(useLanguageStore.getState().language, 'payments.error'),
          isLoading: false,
          type: 'error',
          autoClose: 7000
        })
      if (current()) set({ error: true })
    } finally {
      if (current()) set({ busy: false })
    }
  },
  async create() {
    const { ownerId, amount, busy, methodId } = get()
    const usd = usdFromPCash(amount)
    if (!ownerId || busy || usd === null) return
    const notification = toast.loading(
      translate(useLanguageStore.getState().language, 'payments.status.CREATING')
    )
    set({ busy: true, error: false })
    const current = () =>
      get().ownerId === ownerId && useAuthStore.getState().session?.player.id === ownerId
    try {
      // The persisted order appears in history even if the client loses this response.
      await window.api.skins.createPayment(
        crypto.randomUUID(),
        usd,
        methodId === 'paymongo' ? 'paymongo' : methodId === 'polar' ? 'polar' : 'paymento'
      )
      toast.update(notification, {
        render: translate(useLanguageStore.getState().language, 'payments.checkoutReady'),
        isLoading: false,
        type: 'success',
        autoClose: 4000
      })
      const snapshot = await window.api.skins.payments()
      if (current()) set({ snapshot })
    } catch {
      toast.update(notification, {
        render: translate(useLanguageStore.getState().language, 'payments.error'),
        isLoading: false,
        type: 'error',
        autoClose: 7000
      })
      if (current()) {
        set({ error: true })
        try {
          const snapshot = await window.api.skins.payments()
          if (current()) set({ snapshot })
        } catch {
          /* Keep the previous snapshot and the translated retry notice. */
        }
      }
    } finally {
      if (current()) set({ busy: false })
    }
  }
}))

// Remove account-scoped checkout links as soon as authentication changes, even off the Store screen.
useAuthStore.subscribe((state, previous) => {
  if (state.session?.player.id !== previous.session?.player.id) {
    usePaymentsStore.getState().initialize(state.session?.player.id ?? null)
  }
})
