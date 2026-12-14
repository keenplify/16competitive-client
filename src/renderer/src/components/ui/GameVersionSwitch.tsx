import type { JSX } from 'react'
import { twMerge } from 'tailwind-merge'
import type { GameVersion } from '../../../../shared/game-version'

/** Two-way switch between the supported Counter-Strike versions. */
export function GameVersionSwitch({
  games,
  value,
  onSelect,
  disabled = false,
  className
}: {
  games: readonly GameVersion[]
  value: GameVersion
  onSelect: (game: GameVersion) => void
  disabled?: boolean
  className?: string
}): JSX.Element {
  return (
    <div className={twMerge('grid grid-cols-2 border border-white/15 bg-black/25 p-1', className)}>
      {games.map((version) => (
        <button
          key={version}
          type="button"
          disabled={disabled}
          aria-pressed={value === version}
          className={twMerge(
            'min-w-20 rounded-none px-3 py-1.5 text-xs font-bold tracking-wide focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-40',
            value === version ? 'bg-sky-400 text-sky-950' : 'text-neutral-400 hover:text-white'
          )}
          onClick={() => onSelect(version)}
        >
          CS {version === 'cs13' ? '1.3' : '1.6'}
        </button>
      ))}
    </div>
  )
}
