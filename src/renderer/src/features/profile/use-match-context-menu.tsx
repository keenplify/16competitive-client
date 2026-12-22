import { useDemoExpiry } from './use-demo-expiry'
import { useReplayViewerStore } from '../replay-viewer/replay-viewer.store'
import { hasMatchDemo, type MatchHistoryEntry } from '../../../../shared/match-history'
import {
  useLayoutEffect,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent,
  type MouseEvent
} from 'react'
import { Film } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { useDismissibleMenu } from '../../components/ui/use-dismissible-menu'
import { useTranslation } from '../i18n/i18n'
import { useMatchDemoStore } from './match-demo.store'

export function useMatchContextMenu(className?: string): {
  menu: JSX.Element | null
  onContextMenu: (event: MouseEvent<HTMLElement>, match: MatchHistoryEntry) => void
  onKeyDown: (event: KeyboardEvent<HTMLElement>, match: MatchHistoryEntry) => void
} {
  const [target, setTarget] = useState<{
    id: string
    expiresAt: string | null
    x: number
    y: number
  } | null>(null)
  const expiryLabel = useDemoExpiry(target?.expiresAt, target?.id)
  const ref = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const preparing = useMatchDemoStore((state) => state.preparing)
  const { t } = useTranslation()
  const dismiss = (): void => setTarget(null)
  useDismissibleMenu(Boolean(target && expiryLabel), ref, dismiss)
  useLayoutEffect(() => {
    const menu = ref.current
    if (target && !expiryLabel) {
      trigger.current?.focus()
      return
    }
    if (!target || !menu) return
    // The top layer keeps viewport coordinates independent of draggable window
    // transforms and scrolling containers, while retaining modal focus ownership.
    menu.showPopover()
    const rect = menu.getBoundingClientRect()
    menu.style.left = `${Math.max(8, Math.min(target.x, window.innerWidth - rect.width - 8))}px`
    menu.style.top = `${Math.max(8, Math.min(target.y, window.innerHeight - rect.height - 8))}px`
    menu.querySelector('button')?.focus({ preventScroll: true })
  }, [target, expiryLabel])
  const show = (element: HTMLElement, match: MatchHistoryEntry, x: number, y: number): void => {
    const expiresAt = match.demoExpiresAt ?? null
    // A replay saved on this device still opens after the service deleted its copy.
    const saved = useReplayViewerStore.getState().savedMatchIds.includes(match.id.toLowerCase())
    if (!window.api.matchHistory.watchDemo || !(hasMatchDemo(expiresAt) || saved)) {
      dismiss()
      return
    }
    trigger.current = element
    setTarget({
      id: match.id,
      expiresAt,
      x,
      y
    })
  }
  return {
    onContextMenu: (event, match) => {
      event.preventDefault()
      show(event.currentTarget, match, event.clientX, event.clientY)
    },
    onKeyDown: (event, match) => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
      event.preventDefault()
      const rect = event.currentTarget.getBoundingClientRect()
      show(event.currentTarget, match, rect.left, rect.bottom)
    },
    menu:
      target && expiryLabel ? (
        <div
          ref={ref}
          popover="manual"
          role="menu"
          aria-label={t('demo.watch')}
          className={twMerge(
            'fixed right-auto bottom-auto z-50 m-0 max-h-[calc(100dvh-1rem)] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-none border border-white/20 bg-neutral-900 p-1 text-white',
            className
          )}
          style={{ left: target.x, top: target.y }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' || event.key === 'Tab') {
              dismiss()
              trigger.current?.focus()
            }
          }}
        >
          <button
            type="button"
            role="menuitem"
            aria-disabled={Boolean(preparing)}
            className="flex w-full items-center gap-2 rounded-none px-3 py-2 text-left text-sm hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-sky-300 aria-disabled:opacity-50"
            onClick={() => {
              if (preparing) return
              const id = target.id
              dismiss()
              trigger.current?.focus()
              void useMatchDemoStore.getState().watch(id)
            }}
          >
            <Film className="size-4" aria-hidden />
            {t('demo.watch')}
          </button>
          <p className="px-3 py-2 text-xs text-neutral-300">{expiryLabel}</p>
        </div>
      ) : null
  }
}
