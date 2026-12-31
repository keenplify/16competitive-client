import type { JSX } from 'react'
import { RotateCw } from 'lucide-react'
import { useTranslation } from '../renderer/src/features/i18n/i18n'

/** Phones and tablets use the app in landscape; held upright, this covers it. */
export function RotateDeviceNotice(): JSX.Element {
  const { t } = useTranslation()
  return (
    <div
      role="alert"
      className="fixed inset-0 z-[2147483647] hidden flex-col items-center justify-center gap-5 bg-neutral-950 p-8 text-center text-white portrait:flex"
    >
      <RotateCw className="size-12 text-sky-300" aria-hidden="true" />
      <p className="text-xl font-semibold">{t('mobile.rotate')}</p>
    </div>
  )
}
