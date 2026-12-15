import { useEffect, type JSX } from 'react'
import { AlertTriangle, LoaderCircle, RefreshCw } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { isWebRuntime } from '../../web-runtime'
import { useTranslation } from '../i18n/i18n'
import { outdatedTranslations } from './outdated-translations'
import { useOutdatedStore } from './outdated.store'
import { useUpdaterStore } from './updater.store'

interface OutdatedBannerProps {
  className?: string
}

/** Tells a player their client is behind the latest release and lets them update at once. */
export function OutdatedBanner({ className }: OutdatedBannerProps): JSX.Element | null {
  const { language } = useTranslation()
  const copy = outdatedTranslations[language]
  const newerVersion = useOutdatedStore((state) => state.newerVersion)
  const updating = useOutdatedStore((state) => state.updating)
  const start = useOutdatedStore((state) => state.start)
  const stop = useOutdatedStore((state) => state.stopWatching)
  const update = useOutdatedStore((state) => state.update)
  // The launcher's own update screen takes over once an update is under way.
  const idle = useUpdaterStore((state) => state.status.state === 'idle')
  const web = isWebRuntime()

  useEffect(() => {
    start()
    return stop
  }, [start, stop])

  if (!newerVersion || !idle) return null

  return (
    <aside
      className={twMerge(
        'fixed inset-x-0 top-0 z-40 flex min-h-11 flex-wrap items-center justify-center gap-x-4 gap-y-1 rounded-none border-b border-yellow-600 bg-yellow-400 px-4 py-1.5 text-sm font-semibold text-black shadow-lg',
        className
      )}
      role="status"
      aria-live="polite"
    >
      <span className="flex items-center gap-2">
        <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
        {web ? copy.web : copy.app}
      </span>
      <button
        type="button"
        className="inline-flex h-8 min-w-32 items-center justify-center gap-2 rounded-none border border-black bg-black px-3 text-xs font-bold tracking-wide text-yellow-300 uppercase transition hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:opacity-70"
        disabled={updating}
        onClick={() => void update()}
      >
        {updating ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="size-4" aria-hidden="true" />
        )}
        {web ? copy.refresh : copy.updateNow}
      </button>
    </aside>
  )
}
