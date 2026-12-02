import type { JSX } from 'react'
import { CheckCircle2, Gamepad2 } from 'lucide-react'

export function InstallationSummary({
  title,
  detail,
  path,
  selected
}: {
  title: string
  detail?: string
  path: string
  selected: boolean
}): JSX.Element {
  return (
    <div className="flex items-start gap-3 border border-white/10 bg-white/3 p-4">
      <span className="grid size-10 shrink-0 place-items-center bg-sky-400/10 text-sky-300">
        <Gamepad2 className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-white">{title}</p>
        {detail && <p className="mt-1 text-xs text-neutral-400">{detail}</p>}
        <p className="mt-1 break-all text-xs leading-5 text-neutral-400">{path}</p>
      </div>
      {selected && (
        <CheckCircle2
          className="size-5 shrink-0 text-emerald-300"
          aria-label="Installation found"
        />
      )}
    </div>
  )
}
