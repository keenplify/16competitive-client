import { useCallback, useRef, useState, type JSX } from 'react'
import { ArrowLeftRight, ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { useDismissibleMenu } from './use-dismissible-menu'

export interface TabOrderMenuLabels {
  /** Accessible name and tooltip of the button that opens the menu. */
  open: string
  title: string
  hint: string
  moveEarlier: (tab: string) => string
  moveLater: (tab: string) => string
  reset: string
}

interface TabOrderMenuProps<T extends string> {
  items: readonly { value: T; label: string }[]
  labels: TabOrderMenuLabels
  onMove: (value: T, direction: -1 | 1) => void
  onReset: () => void
  /** The tabs already follow the default order. */
  isDefault: boolean
  className?: string
}

const iconButton =
  'grid size-7 shrink-0 place-items-center text-neutral-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-30'

/** A keyboard-friendly companion to a TabList that lets the player arrange its tabs. */
export function TabOrderMenu<T extends string>({
  items,
  labels,
  onMove,
  onReset,
  isDefault,
  className
}: TabOrderMenuProps<T>): JSX.Element | null {
  // Open state is short-lived presentation state for this control alone.
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const close = useCallback(() => setOpen(false), [])
  useDismissibleMenu(open, rootRef, close)
  if (items.length < 2) return null
  return (
    <div ref={rootRef} className={twMerge('relative shrink-0', className)}>
      <button
        type="button"
        className={twMerge(iconButton, 'size-9', open && 'bg-white/10 text-white')}
        aria-label={labels.open}
        title={labels.open}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((value) => !value)}
      >
        <ArrowLeftRight className="size-4" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="group"
          aria-label={labels.title}
          className="absolute top-full left-0 z-50 mt-1 w-64 border border-white/15 bg-neutral-950/95 p-2 text-white shadow-2xl backdrop-blur-sm"
        >
          <p className="px-1 text-[10px] font-bold tracking-[0.18em] text-sky-300 uppercase">
            {labels.title}
          </p>
          <p className="mt-1 px-1 text-xs leading-5 text-neutral-400">{labels.hint}</p>
          <ol className="mt-2 flex flex-col gap-0.5">
            {items.map((item, index) => (
              <li key={item.value} className="flex items-center gap-1 px-1 py-0.5">
                <span className="min-w-0 flex-1 truncate text-xs font-semibold">{item.label}</span>
                <button
                  type="button"
                  className={iconButton}
                  aria-label={labels.moveEarlier(item.label)}
                  title={labels.moveEarlier(item.label)}
                  disabled={index === 0}
                  onClick={() => onMove(item.value, -1)}
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className={iconButton}
                  aria-label={labels.moveLater(item.label)}
                  title={labels.moveLater(item.label)}
                  disabled={index === items.length - 1}
                  onClick={() => onMove(item.value, 1)}
                >
                  <ChevronRight className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="mt-2 flex h-8 w-full items-center justify-center gap-2 border border-white/10 text-xs font-semibold text-neutral-200 transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
            disabled={isDefault}
            onClick={onReset}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            {labels.reset}
          </button>
        </div>
      )}
    </div>
  )
}
