import type { JSX } from 'react'
import { twMerge } from 'tailwind-merge'
import type { CustomGameBetting } from '../../../../shared/custom-game-bets'
import { formatLocalMinor, localMinorToPcash } from '../../../../shared/community-currency'
import { useTranslation } from '../i18n/i18n'

const choiceClass =
  'flex h-10 min-w-20 flex-col items-center justify-center gap-0.5 rounded-none border border-white/30 px-3 tabular-nums'
const pickedClass = 'border-amber-200 bg-amber-200/15 text-amber-100'

interface RoomBetPickerProps {
  betting: CustomGameBetting
  /** The picked per-player stake in the community's currency, or null for no bet. */
  betMinor: number | null
  customBetText: string
  /**
   * False where the picked format cannot be played without a bet (a community
   * that makes race to 5 its no-bet format): "No bet" is then not offered, and
   * the owner picks race to 5 to play without one.
   */
  allowNoBet: boolean
  disabled?: boolean
  hintId: string
  className?: string
  onChange: (betMinor: number | null, customBetText: string) => void
}

/** The per-player bet choices of a custom room, shared by Create Room and Room Settings. */
export function RoomBetPicker({
  betting,
  betMinor,
  customBetText,
  allowNoBet,
  disabled = false,
  hintId,
  className,
  onChange
}: RoomBetPickerProps): JSX.Element {
  const { t, language } = useTranslation()
  return (
    <div
      className={twMerge('grid min-w-0 gap-2 border border-white/15 bg-black/25 p-3', className)}
    >
      <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
        {t('customRoom.betTitle')}
      </div>
      <p id={hintId} className="min-h-4 text-xs leading-4 text-neutral-400">
        {t('customRoom.betHint')}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label={t('customRoom.betPerPlayer')}
          aria-describedby={hintId}
        >
          {/* Kept in the layout while hidden so the presets never move. */}
          <button
            type="button"
            className={twMerge(
              choiceClass,
              'text-xs text-neutral-200',
              betMinor === null && allowNoBet && pickedClass,
              !allowNoBet && 'invisible'
            )}
            aria-pressed={betMinor === null}
            aria-hidden={!allowNoBet}
            tabIndex={allowNoBet ? undefined : -1}
            disabled={disabled || !allowNoBet}
            onClick={() => onChange(null, '')}
          >
            {t('customRoom.betNoBet')}
          </button>
          {betting.presets.map((preset) => (
            <button
              key={preset.localMinor}
              type="button"
              className={twMerge(choiceClass, betMinor === preset.localMinor && pickedClass)}
              aria-pressed={betMinor === preset.localMinor}
              disabled={disabled}
              onClick={() => onChange(preset.localMinor, '')}
            >
              <span className="text-sm font-semibold leading-none">
                {formatLocalMinor(preset.localMinor, betting.currency.symbol, language)}
              </span>
            </button>
          ))}
        </div>
        {betting.custom.enabled && (
          <label className="flex flex-wrap items-center gap-2 text-xs text-neutral-200">
            <span className="shrink-0">{t('customRoom.betCustom')}</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-sm">{betting.currency.symbol}</span>
              <input
                type="number"
                min={0.01}
                step={0.01}
                inputMode="decimal"
                value={customBetText}
                disabled={disabled}
                placeholder={t('customRoom.betCustomPlaceholder')}
                onChange={(event) => {
                  const next = event.target.value
                  const minor = Math.round(Number(next) * 100)
                  const pcash =
                    Number.isFinite(minor) && minor >= 1
                      ? localMinorToPcash(minor, betting.currency.localPerPcashMicros)
                      : 0
                  onChange(pcash >= 1 && pcash <= 1_000_000 ? minor : null, next)
                }}
                className="h-10 w-28 rounded-none border border-white/30 bg-black/40 px-2 text-sm tabular-nums text-white outline-none focus:border-amber-200"
                aria-label={t('customRoom.betCustom')}
              />
            </span>
          </label>
        )}
      </div>
    </div>
  )
}
