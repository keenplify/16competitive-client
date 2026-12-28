import { useId, type JSX } from 'react'
import { Crosshair, History, Snowflake, Swords, Target, Users, type LucideIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import { useTranslation } from '../i18n/i18n'
import { customModeName } from './custom-mode-name'
import { backendMode, type RoomModeChoice } from './winter-ffa-label'

const modeIcon = (choice: RoomModeChoice): LucideIcon => {
  if (choice === 'winter_ffa') return Snowflake
  const mode = backendMode(choice)
  if (mode === '2v2') return Users
  if (mode === 'ffa') return Crosshair
  if (mode === 'arena') return Target
  return mode === 'cs13_3v3' ? History : Swords
}

/** Every room mode at once, as a menu. Radio inputs keep arrow-key selection. */
export function CustomGameModeList({
  mode,
  choices,
  onChange,
  disabled,
  disabledChoices = [],
  labelledBy,
  describedBy,
  raceToFiveIsNoBet = false,
  className
}: {
  mode: RoomModeChoice
  choices: readonly RoomModeChoice[]
  /** Shown but not selectable, such as formats that need a bet. */
  disabledChoices?: readonly RoomModeChoice[]
  labelledBy: string
  describedBy?: string
  /** The host community plays race to 5 as its no-bet format, so its name says so. */
  raceToFiveIsNoBet?: boolean
  onChange: (mode: RoomModeChoice) => void
  disabled: boolean
  className?: string
}): JSX.Element {
  const { t } = useTranslation()
  const group = useId()
  // A mode the catalog dropped stays visible, so the draft never changes silently.
  const shown = choices.includes(mode) ? choices : [mode, ...choices]

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className={twMerge('flex flex-col gap-1', className)}
    >
      {shown.map((choice) => {
        const Icon = modeIcon(choice)
        const selected = choice === mode
        const unavailable =
          disabled || !choices.includes(choice) || disabledChoices.includes(choice)
        return (
          <label
            key={choice}
            className={twMerge(
              'relative flex min-h-11 shrink-0 cursor-pointer items-center gap-3 border border-transparent border-l-2 bg-white/[0.03] px-3 py-2 text-sm font-semibold text-neutral-300 transition-colors hover:bg-white/10 hover:text-white has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-sky-300',
              selected && 'border-sky-400 bg-sky-400/20 text-white hover:bg-sky-400/20',
              unavailable && 'cursor-not-allowed',
              unavailable && !selected && 'opacity-45'
            )}
          >
            <input
              type="radio"
              className="sr-only"
              name={group}
              value={choice}
              checked={selected}
              disabled={unavailable}
              onChange={() => onChange(choice)}
            />
            <Icon
              className={twMerge('size-4 shrink-0 text-neutral-500', selected && 'text-sky-300')}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 leading-tight wrap-anywhere">
              {customModeName(choice, t, choices, raceToFiveIsNoBet)}
            </span>
          </label>
        )
      })}
    </div>
  )
}
