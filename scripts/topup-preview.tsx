// Isolated design fixture with sample top-ups; no backend requests are made.
import { createRoot } from 'react-dom/client'
import { ToastContainer } from 'react-toastify'
import { PCashTopUpModal } from '../src/renderer/src/features/skins/PCashTopUp'
import { usePaymentsStore } from '../src/renderer/src/features/skins/payments.store'
import { useAuthStore } from '../src/renderer/src/features/auth/auth.store'
import type { PaymentSnapshot } from '../src/shared/payments'
import '../src/renderer/src/assets/main.css'

const q = new URLSearchParams(location.search)
const playerId = '00000000-0000-4000-8000-000000000002'
const method = {
  name: 'GCash',
  currency: 'PHP',
  minorPerUsd: 5800,
  accountName: 'Papa Cash',
  accountNumber: '0917 000 0000',
  instructions: '',
  qrImage: null
}
const snapshot: PaymentSnapshot = {
  enabled: true,
  pCash: 1200,
  orders: [],
  manual: {
    methods: [{ id: '11111111-1111-4111-8111-111111111111', ...method }],
    orders: [
      {
        id: '22222222-2222-4222-8222-222222222222',
        methodId: '11111111-1111-4111-8111-111111111111',
        method,
        amount: 10,
        pCashAmount: 1000,
        transferMinor: 58000,
        status: q.get('state') === 'submitted' ? 'SUBMITTED' : 'AWAITING_TRANSFER',
        reference: null,
        senderName: null,
        reviewNote: null,
        createdAt: new Date(Date.now() - 20 * 60_000).toISOString()
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        methodId: '11111111-1111-4111-8111-111111111111',
        method,
        amount: 5,
        pCashAmount: 500,
        transferMinor: 29000,
        status: 'APPROVED',
        reference: '12345',
        senderName: 'Juan',
        reviewNote: null,
        createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString()
      }
    ]
  }
}
window.api = {
  skins: { payments: async () => snapshot, refreshPayment: async () => snapshot }
} as never
useAuthStore.setState({ session: { player: { id: playerId } } as never })
usePaymentsStore.getState().initialize(playerId)
usePaymentsStore.setState({
  open: true,
  snapshot,
  methodId: '11111111-1111-4111-8111-111111111111',
  methodResolved: true
})
if (q.get('view') === 'history') usePaymentsStore.setState({ historyOpen: true })
createRoot(document.getElementById('root')!).render(
  <>
    <PCashTopUpModal />
    <ToastContainer theme="dark" />
  </>
)
