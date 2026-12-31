import type { JSX, ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import { HelpTooltip } from '../../components/ui/HelpTooltip'
import { useTranslation } from '../i18n/i18n'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { backendMode, supportsClassicMode, type RoomModeChoice } from './winter-ffa-label'

/** Undefined keeps the server's default; null is the mode and map default. */
export interface RoomRules {
  classicMode: boolean
  friendlyFire?: boolean
  technicalTimeouts?: boolean
  fadeToBlack?: boolean
  disableBreaks?: boolean
  knifeRound?: boolean
  startingMoney?: number | null
  roundTimeMinutes?: number | null
  freezeTimeSeconds: number | null
}

// Quick picks for a new room. Room settings accepts any value in range.
const MONEY = [1000, 2400, 5000, 8000, 10000, 16000]
const ROUND_MINUTES = [1, 1.5, 1.75, 2, 2.5, 3, 5]
const FREEZE_SECONDS = [0, 3, 5, 6, 10, 15, 20]

const rowClass =
  'flex min-h-10 items-center gap-2 border-b border-white/10 text-sm text-neutral-200'

export function SwitchRow({
  label,
  help,
  describedBy,
  checked,
  disabled,
  onChange
}: {
  label: string
  help?: string
  describedBy?: string
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}): JSX.Element {
  return (
    <div className={rowClass}>
      <label
        className={twMerge(
          'relative order-1 flex min-h-10 min-w-0 flex-1 cursor-pointer items-center justify-between gap-3',
          disabled && 'cursor-not-allowed opacity-45'
        )}
      >
        <span className="min-w-0 leading-tight break-words">{label}</span>
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          aria-describedby={describedBy}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span
          aria-hidden="true"
          className="relative h-5 w-10 shrink-0 border border-white/25 bg-black/50 transition-colors peer-checked:border-sky-400 peer-checked:bg-sky-400/30 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-300 after:absolute after:inset-y-0.5 after:left-0.5 after:w-4 after:bg-neutral-500 after:transition-transform peer-checked:after:translate-x-[1.125rem] peer-checked:after:bg-sky-300 motion-reduce:after:transition-none"
        />
      </label>
      {help && <HelpTooltip text={help} className="order-2" />}
    </div>
  )
}

function ChoiceRow({
  label,
  value,
  values,
  format = String,
  disabled,
  onChange
}: {
  label: string
  value: number | null
  values: readonly number[]
  format?: (value: number) => string
  disabled: boolean
  onChange: (value: number | null) => void
}): JSX.Element {
  const { t } = useTranslation()
  // A value saved in room settings may not be a quick pick; it stays selectable.
  const options =
    value === null || values.includes(value)
      ? values
      : [...values, value].sort((left, right) => left - right)
  return (
    <label className={twMerge(rowClass, 'justify-between gap-3', disabled && 'opacity-45')}>
      <span className="min-w-0 leading-tight break-words">{label}</span>
      <select
        className="h-8 w-20 shrink-0 lg:w-28 rounded-none border border-white/15 bg-black/45 px-2 text-sm text-white outline-none transition focus:border-sky-400"
        value={value ?? ''}
        disabled={disabled}
        onChange={(event) =>
          onChange(event.target.value === '' ? null : Number(event.target.value))
        }
      >
        <option value="">{t('customRoom.default')}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {format(option)}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Any value in range; blank is the default. The browser reports values out of range. */
function NumberRow({
  label,
  help,
  value,
  min,
  max,
  step,
  disabled,
  onChange
}: {
  label: string
  help: string
  value: number | null
  min: number
  max: number
  step: number
  disabled: boolean
  onChange: (value: number | null) => void
}): JSX.Element {
  const { t } = useTranslation()
  return (
    <div className={rowClass}>
      <label
        className={twMerge(
          'flex min-h-10 min-w-0 flex-1 items-center justify-between gap-3',
          disabled && 'opacity-45'
        )}
      >
        <span className="min-w-0 leading-tight break-words">{label}</span>
        <input
          type="number"
          className="h-8 w-20 shrink-0 lg:w-28 rounded-none border border-white/15 bg-black/45 px-2 text-sm text-white outline-none transition focus:border-sky-400"
          min={min}
          max={max}
          step={step}
          value={value ?? ''}
          placeholder={t('customRoom.default')}
          disabled={disabled}
          onChange={(event) =>
            onChange(event.target.value === '' ? null : Number(event.target.value))
          }
        />
      </label>
      <HelpTooltip text={help} />
    </div>
  )
}

/** Match rules of a room. Rows a mode does not have stay in place, dimmed. */
export function RoomRuleOptions({
  mode,
  rules,
  editing = false,
  disabled,
  onChange,
  className,
  children
}: {
  mode: RoomModeChoice
  rules: RoomRules
  /** Room settings: exact numbers, and friendly fire for Arena too. */
  editing?: boolean
  disabled: boolean
  onChange: (change: Partial<RoomRules>) => void
  className?: string
  children?: ReactNode
}): JSX.Element {
  const { t } = useTranslation()
  const knifeRoundDefault = usePartnerBrandingStore(
    (state) => state.branding?.customKnifeRound === true
  )
  const backend = backendMode(mode)
  const teamRules = backend !== 'ffa' && backend !== 'arena'
  const timed = backend !== 'ffa'
  const friendlyFire = editing || backend !== 'arena'
  return (
    <div className={twMerge('grid grid-cols-1 content-start', className)}>
      {editing ? (
        <>
          <NumberRow
            label={t('customRoom.startingMoney')}
            help={t('customRoom.moneyHint')}
            value={teamRules ? (rules.startingMoney ?? null) : null}
            min={800}
            max={16000}
            step={1}
            disabled={disabled || !teamRules}
            onChange={(startingMoney) => onChange({ startingMoney })}
          />
          <NumberRow
            label={t('customRoom.roundTime')}
            help={t('customRoom.roundTimeHint')}
            value={timed ? (rules.roundTimeMinutes ?? null) : null}
            min={0.1}
            max={60}
            step={0.01}
            disabled={disabled || !timed}
            onChange={(roundTimeMinutes) => onChange({ roundTimeMinutes })}
          />
          <NumberRow
            label={t('customRoom.freezeTime')}
            help={t('customRoom.freezeTimeHint')}
            value={timed ? rules.freezeTimeSeconds : null}
            min={0}
            max={20}
            step={1}
            disabled={disabled || !timed}
            onChange={(freezeTimeSeconds) => onChange({ freezeTimeSeconds })}
          />
        </>
      ) : (
        <>
          <ChoiceRow
            label={t('customRoom.startingMoney')}
            value={teamRules && rules.startingMoney !== 800 ? (rules.startingMoney ?? null) : null}
            values={MONEY}
            format={(value) => `$${value.toLocaleString('en-US')}`}
            disabled={disabled || !teamRules}
            onChange={(startingMoney) => onChange({ startingMoney })}
          />
          <ChoiceRow
            label={t('customRoom.roundTime')}
            value={timed ? (rules.roundTimeMinutes ?? null) : null}
            values={ROUND_MINUTES}
            disabled={disabled || !timed}
            onChange={(roundTimeMinutes) => onChange({ roundTimeMinutes })}
          />
          <ChoiceRow
            label={t('customRoom.freezeTime')}
            value={timed ? rules.freezeTimeSeconds : null}
            values={FREEZE_SECONDS}
            disabled={disabled || !timed}
            onChange={(freezeTimeSeconds) => onChange({ freezeTimeSeconds })}
          />
        </>
      )}
      <SwitchRow
        label={t('customRoom.friendlyFire')}
        help={t('customRoom.friendlyFireHint')}
        checked={friendlyFire && (rules.friendlyFire ?? backend !== 'arena')}
        disabled={disabled || !friendlyFire}
        onChange={(value) => onChange({ friendlyFire: value })}
      />
      <SwitchRow
        label={t('customRoom.technicalTimeouts')}
        help={t('customRoom.technicalTimeoutHint')}
        checked={teamRules && (rules.technicalTimeouts ?? true)}
        disabled={disabled || !teamRules}
        onChange={(value) => onChange({ technicalTimeouts: value })}
      />
      <SwitchRow
        label={t('customRoom.fadeToBlack')}
        help={t('customRoom.fadeToBlackHint')}
        checked={teamRules && rules.fadeToBlack === true}
        disabled={disabled || !teamRules}
        onChange={(value) => onChange({ fadeToBlack: value })}
      />
      <SwitchRow
        label={t('customRoom.knifeRound')}
        help={t('customRoom.knifeRoundHint')}
        checked={teamRules && (rules.knifeRound ?? knifeRoundDefault)}
        disabled={disabled || !teamRules}
        onChange={(value) => onChange({ knifeRound: value })}
      />
      <SwitchRow
        label={t('customRoom.disableBreaks')}
        help={t('customRoom.disableBreaksHint')}
        checked={teamRules && rules.disableBreaks === true}
        disabled={disabled || !teamRules}
        onChange={(value) => onChange({ disableBreaks: value })}
      />
      {/* Classic Mode is CS 1.6 only. Its row is last and reserved, so hiding it moves nothing. */}
      <div className="min-h-10">
        {supportsClassicMode(mode) && (
          <SwitchRow
            label={t('classic.title')}
            help={t('customRoom.classicModeHint')}
            checked={rules.classicMode}
            disabled={disabled}
            onChange={(value) => onChange({ classicMode: value })}
          />
        )}
      </div>
      {children}
    </div>
  )
}
