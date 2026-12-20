import { create } from 'zustand'
import type { EmailPreference } from '../../../../shared/email-preference'

interface EmailState {
  owner: string
  data: EmailPreference | null
  open: boolean
  failed: boolean
  /** A request from the verification form is in flight. */
  busy: boolean
  /** Client setup shows the form as one of its steps, so the dialog stays closed meanwhile. */
  inline: boolean
}

export const useEmailStore = create<EmailState>(() => ({ owner: '', data: null, open: false, failed: false, busy: false, inline: false }))

/** Same as the dialog's "Not now": no prompt again for this session. */
export function deferEmail(owner: string): void {
  sessionStorage.setItem(`email-later:${owner}`, '1')
  useEmailStore.setState({ open: false })
}
export async function loadEmail(owner: string, prompt: boolean): Promise<void> {
  useEmailStore.setState({ owner, data: null, failed: false, open: false })
  if (!owner) return
  try {
    const data = await window.api.auth.emailPreference({ action: 'status' })
    if (useEmailStore.getState().owner === owner)
      useEmailStore.setState({ data, open: prompt && (!data.verified || data.marketing === null) && !sessionStorage.getItem(`email-later:${owner}`) })
  } catch {
    if (useEmailStore.getState().owner === owner) useEmailStore.setState({ failed: true })
  }
}
