import type { ReactNode, JSX, DragEvent } from 'react'
import { twMerge } from 'tailwind-merge'
import { DialogHelpButton } from './DialogHelpButton'

export interface TabListItem<T extends string> {
  value: T
  label: string
  icon?: ReactNode
  disabled?: boolean
  title?: string
  /**
   * A button in the tab row that does something instead of opening a view; it is never
   * selected. It keeps the tab role so every theme draws it like its neighbours.
   */
  action?: boolean
  /** Draws attention to the item, such as a suggested action. */
  highlighted?: boolean
  help?: { label: string; onClick: () => void }
}

interface TabListProps<T extends string> {
  value: T
  items: readonly TabListItem<T>[]
  ariaLabel: string
  onChange: (value: T) => void
  /** Lets the player drag a tab onto another to put it there. */
  onReorder?: (value: T, target: T) => void
  className?: string
}

const DRAG_TYPE = 'application/x-launcher-tab'

export function TabList<T extends string>({
  value,
  items,
  ariaLabel,
  onChange,
  onReorder,
  className
}: TabListProps<T>): JSX.Element {
  const draggedValue = (event: DragEvent): T | undefined => {
    const dragged = event.dataTransfer.getData(DRAG_TYPE)
    return items.find((item) => item.value === dragged)?.value
  }
  // The drop marker is a data attribute, so dragging never re-renders or shifts the tabs.
  const markDropTarget = (event: DragEvent<HTMLElement>, active: boolean): void => {
    if (active) event.currentTarget.setAttribute('data-drop-target', '')
    else event.currentTarget.removeAttribute('data-drop-target')
  }
  return (
    <div
      className={twMerge(
        'launcher-tabs flex gap-1 overflow-x-auto border-b border-white/15 pb-1',
        className
      )}
      role="tablist"
      aria-label={ariaLabel}
    >
      {items.map((item) => {
        const selected = !item.action && value === item.value
        return (
          <div
            key={item.value}
            role="presentation"
            data-selected={selected ? '' : undefined}
            className="relative shrink-0 data-drop-target:outline-1 data-drop-target:-outline-offset-1 data-drop-target:outline-sky-300/70 data-drop-target:outline-dashed"
            draggable={onReorder && !item.action ? true : undefined}
            onDragStart={
              onReorder
                ? (event) => {
                    event.dataTransfer.setData(DRAG_TYPE, item.value)
                    event.dataTransfer.effectAllowed = 'move'
                  }
                : undefined
            }
            onDragOver={
              onReorder
                ? (event) => {
                    if (!event.dataTransfer.types.includes(DRAG_TYPE)) return
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'move'
                    markDropTarget(event, true)
                  }
                : undefined
            }
            onDragLeave={onReorder ? (event) => markDropTarget(event, false) : undefined}
            onDrop={
              onReorder
                ? (event) => {
                    markDropTarget(event, false)
                    const dragged = draggedValue(event)
                    if (!dragged) return
                    event.preventDefault()
                    if (dragged !== item.value) onReorder(dragged, item.value)
                  }
                : undefined
            }
          >
            <button
              type="button"
              role="tab"
              data-has-help={item.help ? '' : undefined}
              aria-selected={selected}
              disabled={item.disabled}
              title={item.title}
              className={twMerge(
                'flex h-9 min-w-24 shrink-0 items-center justify-center gap-2 whitespace-nowrap border-b-2 border-transparent px-3 text-xs font-bold tracking-wide text-neutral-300 uppercase transition hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-40 sm:px-5',
                item.help && 'min-w-32 pr-9 sm:pr-9',
                item.highlighted &&
                  'border-amber-300/60 bg-amber-300/10 text-amber-100 hover:bg-amber-300/15 hover:text-amber-50',
                selected &&
                  'border-sky-300 bg-sky-300/10 text-sky-200 hover:bg-sky-300/10 hover:text-sky-200'
              )}
              onClick={() => onChange(item.value)}
            >
              {item.icon}
              {item.label}
            </button>
            {item.help && (
              <span className="launcher-tab-help absolute inset-y-0 right-1.5 inline-flex items-center text-neutral-300">
                <DialogHelpButton {...item.help} />
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}
