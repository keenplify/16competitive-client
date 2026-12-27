import { toast, type Id } from 'react-toastify'
import { translate, useLanguageStore, type TranslationKey } from '../i18n/i18n'

/**
 * The Web Helper installs its own updates before it answers a link from this page, which
 * takes up to a minute. One tracker follows one link and shows that wait as a toast.
 */
export interface HelperUpdateToast {
  /** Pass every answer about the link; `updating` is absent on servers without the report. */
  observe: (status: { verified?: boolean; updating?: boolean; updateProgress?: number | null }) => void
  isUpdating: () => boolean
  /** The page stopped waiting although the update never finished. */
  timeOut: () => void
  /** The wait was cancelled or replaced. Does nothing once the toast has settled. */
  dismiss: () => void
}

const TOAST_CLASS = 'web-helper-update-toast'
const running = new Set<Id>()

/**
 * Joining and creating wait for the helper. While it updates, their buttons only draw
 * attention to the toast: returns true when the click must do nothing else.
 */
export function highlightHelperUpdate(): boolean {
  if (running.size === 0) return false
  for (const element of document.querySelectorAll(`.${TOAST_CLASS}`)) {
    element.getAnimations().forEach((animation) => animation.cancel())
    element.animate(
      [
        { boxShadow: 'inset 0 0 0 100vmax rgba(103,232,249,.3)' },
        { boxShadow: 'inset 0 0 0 100vmax rgba(103,232,249,0)' }
      ],
      { duration: 700 }
    )
  }
  return true
}

/** Bar length from 0 to 1. Kept below 1, where react-toastify would close the toast by itself. */
function barLength(percent: number | null | undefined): number {
  return typeof percent === 'number' && percent > 0 ? Math.min(percent / 100, 0.99) : 0
}

export function createHelperUpdateToast(): HelperUpdateToast {
  let id: Id | null = null
  let shown = 0
  const t = (key: TranslationKey): string => translate(useLanguageStore.getState().language, key)
  const settle = (key: TranslationKey, type: 'success' | 'info' | 'error'): void => {
    if (id === null) return
    running.delete(id)
    toast.update(id, {
      render: t(key),
      type,
      isLoading: false,
      // Hands the bar back to the ordinary closing countdown.
      progress: undefined,
      className: undefined,
      autoClose: type === 'success' ? 3_500 : 6_000,
      closeButton: true
    })
    id = null
  }
  return {
    observe: ({ verified, updating, updateProgress }) => {
      if (updating === true && verified !== true) {
        const progress = barLength(updateProgress)
        if (id === null) {
          shown = progress
          id = toast.loading(t('webHelper.updating'), {
            progress,
            className: TOAST_CLASS,
            // It must stay up: blocked buttons point at it.
            closeOnClick: false,
            draggable: false
          })
          running.add(id)
        } else if (progress > shown) {
          // Reports can arrive out of order; the bar only moves forward.
          shown = progress
          toast.update(id, { progress })
        }
      }
      // The helper withdraws the report when it keeps the installed version.
      else if (updating === true) settle('webHelper.updated', 'success')
      else settle('webHelper.updateSkipped', 'info')
    },
    isUpdating: () => id !== null,
    timeOut: () => settle('webHelper.updateTimedOut', 'error'),
    dismiss: () => {
      if (id !== null) {
        running.delete(id)
        toast.dismiss(id)
      }
      id = null
    }
  }
}
