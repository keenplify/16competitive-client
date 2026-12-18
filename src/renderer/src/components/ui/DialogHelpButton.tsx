import type { JSX } from 'react'
import { CircleHelp } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

export function DialogHelpButton({
  label,
  onClick,
  className
}: {
  label: string
  onClick: () => void
  className?: string
}): JSX.Element {
  return (
    <button
      type="button"
      className={twMerge(
        'dialog-help-button inline-flex size-5 shrink-0 items-center justify-center text-current/70 hover:text-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300',
        className
      )}
      aria-label={label}
      aria-haspopup="dialog"
      onClick={onClick}
    >
      <CircleHelp className="size-4" aria-hidden="true" />
    </button>
  )
}
