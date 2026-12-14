import { RotateCcw, SlidersHorizontal } from 'lucide-react'
import type { JSX } from 'react'
import { twMerge } from 'tailwind-merge'
import { Button } from '../../components/ui/Button'
import { useTranslation } from '../i18n/i18n'
import { useLegacyGameStore } from './legacy-game.store'

/** Windows only: edit or reset the profile of the Counter-Strike 1.3 menu fix. */
export function Cs13MenuFixSetting({
  canEdit = true,
  className
}: {
  /** False while there is no Counter-Strike 1.3 installation to edit the profile for. */
  canEdit?: boolean
  className?: string
}): JSX.Element {
  const { t } = useTranslation()
  const busy = useLegacyGameStore((state) => state.status !== 'idle' && state.status !== 'loading')
  const displayFix = useLegacyGameStore((state) => state.displayFix)
  return (
    <div className={twMerge('mt-3', className)}>
      <h4 className="text-sm font-semibold">{t('legacy.displayFix.title')}</h4>
      <p className="mt-1 text-sm text-neutral-400">{t('legacy.displayFix.help')}</p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Button
          variant="secondary"
          disabled={busy || !canEdit}
          onClick={() => void displayFix('edit')}
        >
          <SlidersHorizontal className="mr-2 size-4 shrink-0" aria-hidden="true" />
          {t('legacy.displayFix.edit')}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void displayFix('reset')}>
          <RotateCcw className="mr-2 size-4 shrink-0" aria-hidden="true" />
          {t('legacy.displayFix.reset')}
        </Button>
      </div>
    </div>
  )
}
