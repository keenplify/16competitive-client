import { useId, useRef, useState, type JSX } from 'react'
import { CircleHelp } from 'lucide-react'
import { AnchoredTooltip } from '../../components/ui/AnchoredTooltip'
import { useInventoryText } from '../inventory/inventory-i18n'

interface AppearanceSettingRowProps {
  label: string
  checked: boolean
  disabled: boolean
  onChange: (value: boolean) => void
  preview?: string
}

export function AppearanceSettingRow({
  label, checked, disabled, onChange, preview
}: AppearanceSettingRowProps): JSX.Element {
  const t = useInventoryText()
  const checkboxId = useId()
  const tooltipId = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const [showPreview, setShowPreview] = useState(false)
  return (
    <li className="relative flex min-h-12 items-center gap-2 border-b border-white/10 px-4 py-2 text-base font-semibold hover:bg-white/5 focus-within:bg-white/5">
      <label htmlFor={checkboxId} className="cursor-pointer after:absolute after:inset-0">
        {label}
      </label>
      {preview && (
        <>
          <button
            type="button"
            ref={trigger}
            aria-label={`${t('preview')} · ${label}`}
            aria-describedby={showPreview ? tooltipId : undefined}
            className="relative grid size-7 place-items-center text-neutral-400 hover:text-white focus-visible:outline-sky-300"
            onMouseEnter={() => setShowPreview(true)}
            onMouseLeave={() => setShowPreview(false)}
            onFocus={() => setShowPreview(true)}
            onBlur={() => setShowPreview(false)}
            onClick={() => setShowPreview(true)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && showPreview) {
                event.stopPropagation()
                setShowPreview(false)
              }
            }}
          >
            <CircleHelp aria-hidden="true" className="size-4" />
          </button>
          {showPreview && (
            <AnchoredTooltip
              id={tooltipId}
              anchorRef={trigger}
              className="max-w-[calc(100vw-2rem)] overflow-hidden bg-neutral-900 p-0"
            >
              <img src={preview} alt={label} className="block max-h-[45vh] max-w-[min(36rem,calc(100vw-2.25rem))] object-contain" />
            </AnchoredTooltip>
          )}
        </>
      )}
      <input
        id={checkboxId}
        type="checkbox"
        className="relative ml-auto size-5 shrink-0 accent-violet-500"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
    </li>
  )
}
