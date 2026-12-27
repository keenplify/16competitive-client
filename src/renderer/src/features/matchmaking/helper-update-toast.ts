import { toast, type Id } from 'react-toastify'
import { translate, useLanguageStore, type TranslationKey } from '../i18n/i18n'

/**
 * The Web Helper installs its own updates before it answers a link from this page, which
 * takes up to a minute. One tracker follows one link and shows that wait as a toast.
 */
export interface HelperUpdateToast {
  /** Pass every answer about the link; `updating` is absent on servers without the report. */
  observe: (status: { verified?: boolean; updating?: boolean }) => void
  isUpdating: () => boolean
  /** The page stopped waiting although the update never finished. */
  timeOut: () => void
  /** The wait was cancelled or replaced. Does nothing once the toast has settled. */
  dismiss: () => void
}

export function createHelperUpdateToast(): HelperUpdateToast {
  let id: Id | null = null
  const t = (key: TranslationKey): string => translate(useLanguageStore.getState().language, key)
  const settle = (key: TranslationKey, type: 'success' | 'info' | 'error'): void => {
    if (id === null) return
    toast.update(id, {
      render: t(key),
      type,
      isLoading: false,
      autoClose: type === 'success' ? 3_500 : 6_000,
      closeButton: true
    })
    id = null
  }
  return {
    observe: ({ verified, updating }) => {
      if (updating === true && verified !== true) id ??= toast.loading(t('webHelper.updating'))
      // The helper withdraws the report when it keeps the installed version.
      else if (updating === true) settle('webHelper.updated', 'success')
      else settle('webHelper.updateSkipped', 'info')
    },
    isUpdating: () => id !== null,
    timeOut: () => settle('webHelper.updateTimedOut', 'error'),
    dismiss: () => {
      if (id !== null) toast.dismiss(id)
      id = null
    }
  }
}
