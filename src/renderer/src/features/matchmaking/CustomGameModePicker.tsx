import { useId, type JSX } from 'react'
import { twMerge } from 'tailwind-merge'
import { useTranslation } from '../i18n/i18n'
import { CustomGameModeHelp } from './CustomGameModeHelp'
import { customModeName } from './custom-mode-name'
import type { RoomModeChoice } from './winter-ffa-label'

export function CustomGameModePicker({
  mode,
  choices,
  onChange,
  disabled,
  disabledChoices = [],
  describedBy,
  raceToFiveIsNoBet = false,
  className,
  selectClassName
}: {
  mode: RoomModeChoice
  choices: readonly RoomModeChoice[]
  /** Shown but not selectable, such as formats that need a bet. */
  disabledChoices?: readonly RoomModeChoice[]
  describedBy?: string
  /** The host community plays race to 5 as its no-bet format, so its name says so. */
  raceToFiveIsNoBet?: boolean
  onChange: (mode: RoomModeChoice) => void
  disabled: boolean
  className?: string
  selectClassName: string
}): JSX.Element {
  const { t } = useTranslation()
  const id = useId()

  return (
    <div
      className={twMerge('grid min-w-0 gap-1.5 text-xs font-semibold text-neutral-300', className)}
    >
      <div className="flex items-center gap-1.5">
        <label htmlFor={id}>{t('customRoom.mode')}</label>
        <CustomGameModeHelp
          mode={mode}
          modeName={customModeName(mode, t, choices, raceToFiveIsNoBet)}
        />
      </div>
      <select
        id={id}
        className={selectClassName}
        value={mode}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(event) => {
          const choice = choices.find(
            (value) => value === event.target.value && !disabledChoices.includes(value)
          )
          if (choice) onChange(choice)
        }}
      >
        {!choices.includes(mode) && (
          <option value={mode} disabled hidden>
            {customModeName(mode, t, [], raceToFiveIsNoBet)}
          </option>
        )}
        {choices.map((choice) => (
          <option key={choice} value={choice} disabled={disabledChoices.includes(choice)}>
            {customModeName(choice, t, choices, raceToFiveIsNoBet)}
          </option>
        ))}
      </select>
    </div>
  )
}
