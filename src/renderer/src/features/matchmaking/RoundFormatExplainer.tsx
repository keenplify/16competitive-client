import type { JSX, ReactNode } from 'react'
import { ArrowDown, ArrowLeftRight, ArrowRight } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import type {
  FfaFormat,
  FirstToFormat,
  ModeFormat,
  RoundFormat
} from '../../../../shared/round-format'
import { useTranslation } from '../i18n/i18n'

function Half({
  label,
  rounds,
  caption
}: {
  label: string
  rounds: number
  caption: string
}): JSX.Element {
  return (
    <div className="min-w-0 flex-1 border border-white/15 bg-white/5 p-3">
      <p className="text-[11px] font-bold tracking-[0.18em] text-neutral-300 uppercase">{label}</p>
      <div className="mt-2 flex flex-wrap gap-1" aria-hidden="true">
        {Array.from({ length: rounds }, (_, index) => (
          <span key={index} className="size-3 bg-sky-400" />
        ))}
      </div>
      <p className="mt-2 text-sm font-semibold text-white">{caption}</p>
    </div>
  )
}

function Step({ children, className }: { children: ReactNode; className?: string }): JSX.Element {
  return (
    <div
      className={twMerge(
        'flex min-h-11 items-center justify-center border border-white/15 bg-white/5 px-3 py-2 text-center text-sm font-semibold text-white',
        className
      )}
    >
      {children}
    </div>
  )
}

/** A question in the flow, drawn with the amber accent. */
function Question({ children }: { children: ReactNode }): JSX.Element {
  return <Step className="border-amber-400/60 bg-amber-400/10 text-amber-200">{children}</Step>
}

function Down({ label }: { label?: string }): JSX.Element {
  return (
    <div className="flex h-7 items-center justify-center gap-1 text-[11px] font-bold tracking-[0.14em] text-neutral-400 uppercase">
      <ArrowDown className="size-4" aria-hidden="true" />
      {label}
    </div>
  )
}

function Across({ label }: { label: string }): JSX.Element {
  return (
    <div className="flex items-center justify-center gap-1 px-2 text-[11px] font-bold tracking-[0.14em] text-neutral-400 uppercase">
      {label}
      <ArrowRight className="size-4" aria-hidden="true" />
    </div>
  )
}

function Halves({ format }: { format: RoundFormat }): JSX.Element {
  const { t } = useTranslation()
  const { halfRounds, roundsToWin, overtimeHalfRounds, race } = format
  return (
    <>
      <div className="flex items-stretch gap-2">
        <Half
          label={t('modeExplainer.firstHalf')}
          rounds={halfRounds}
          caption={
            race
              ? t('modeExplainer.raceTag', { target: halfRounds })
              : t('modeExplainer.rounds', { count: halfRounds })
          }
        />
        <div className="flex w-16 shrink-0 flex-col items-center justify-center gap-1 text-center text-[11px] leading-4 text-neutral-300">
          <ArrowLeftRight className="size-5 text-amber-400" aria-hidden="true" />
          {t('modeExplainer.swap')}
        </div>
        <Half
          label={t('modeExplainer.secondHalf')}
          rounds={race ? 0 : halfRounds}
          caption={
            race
              ? t('modeExplainer.raceSecondHalf', { target: roundsToWin })
              : t('modeExplainer.rounds', { count: halfRounds })
          }
        />
      </div>
      {format.pickupsOnly && (
        <p className="text-sm leading-6 text-neutral-300">{t('modeExplainer.arenaIntro')}</p>
      )}
      <div className="grid grid-cols-[minmax(0,11fr)_auto_minmax(0,13fr)]">
        <Step>{t('modeExplainer.flowRoundEnds')}</Step>
        <span className="col-span-2" />
        <Down />
        <span className="col-span-2" />
        <Question>{t('modeExplainer.flowHasTarget', { target: roundsToWin })}</Question>
        <Across label={t('modeExplainer.yes')} />
        <Step className="border-sky-400/60 bg-sky-400/10">{t('modeExplainer.flowMatchOver')}</Step>
        <Down label={t('modeExplainer.no')} />
        <span className="col-span-2" />
        <Question>
          {race
            ? t('modeExplainer.flowRaceSwap', { count: halfRounds })
            : t('modeExplainer.flowTied', { half: halfRounds })}
        </Question>
        <Across label={t('modeExplainer.yes')} />
        <Step className="row-span-3 flex-col items-start justify-start gap-1 border-amber-400/60 bg-amber-400/5 text-left">
          <span className="text-xs font-bold tracking-[0.22em] text-amber-400 uppercase">
            {t(
              race
                ? 'modeExplainer.swap'
                : overtimeHalfRounds
                  ? 'modeExplainer.overtime'
                  : 'modeExplainer.decider'
            )}
          </span>
          {race ? (
            <span className="font-normal leading-5 text-neutral-200">
              {t('modeExplainer.raceSwapRule')}
            </span>
          ) : overtimeHalfRounds ? (
            <>
              <span className="font-normal leading-5 text-neutral-200">
                {t('modeExplainer.overtimeRule', {
                  count: overtimeHalfRounds * 2,
                  half: overtimeHalfRounds,
                  needed: overtimeHalfRounds + 1
                })}
              </span>
              <span className="font-normal leading-5 text-neutral-400">
                {t('modeExplainer.overtimeRepeat')}
              </span>
            </>
          ) : (
            <span className="font-normal leading-5 text-neutral-200">
              {t('modeExplainer.deciderRule')}
            </span>
          )}
        </Step>
        <Down label={t('modeExplainer.no')} />
        <span />
        <Step>{t('modeExplainer.flowNextRound')}</Step>
        <span />
      </div>
    </>
  )
}

function FirstTo({ format }: { format: FirstToFormat }): JSX.Element {
  const { t } = useTranslation()
  return (
    <>
      <p className="border border-white/15 bg-white/5 px-4 py-3 text-sm leading-6 text-neutral-200">
        {t('modeExplainer.firstToIntro', { target: format.roundsToWin })}
      </p>
      <div className="grid grid-cols-[minmax(0,11fr)_auto_minmax(0,13fr)]">
        <Step>{t('modeExplainer.flowRoundEnds')}</Step>
        <span className="col-span-2" />
        <Down />
        <span className="col-span-2" />
        <Question>{t('modeExplainer.flowHasTarget', { target: format.roundsToWin })}</Question>
        <Across label={t('modeExplainer.yes')} />
        <Step className="border-sky-400/60 bg-sky-400/10">{t('modeExplainer.flowMatchOver')}</Step>
        <Down label={t('modeExplainer.no')} />
        <span className="col-span-2" />
        <Step>{t('modeExplainer.flowNextRound')}</Step>
        <span className="col-span-2" />
      </div>
    </>
  )
}

function FreeForAll({ format }: { format: FfaFormat }): JSX.Element {
  const { t } = useTranslation()
  return (
    <>
      <p className="border border-white/15 bg-white/5 px-4 py-3 text-sm leading-6 text-neutral-200">
        {t('modeExplainer.ffaIntro')}
      </p>
      <div className="grid grid-cols-[minmax(0,11fr)_auto_minmax(0,13fr)]">
        <Step>{t('modeExplainer.ffaKill')}</Step>
        <span className="col-span-2" />
        <Down />
        <span className="col-span-2" />
        {format.leaderBounty && (
          <>
            <Question>{t('modeExplainer.ffaBountyQ')}</Question>
            <Across label={t('modeExplainer.yes')} />
            <Step className="border-amber-400/60 bg-amber-400/5">
              {t('modeExplainer.ffaBonus')}
            </Step>
            <Down />
            <span className="col-span-2" />
          </>
        )}
        <Question>{t('modeExplainer.ffaTargetQ', { target: format.target })}</Question>
        <Across label={t('modeExplainer.yes')} />
        <Step className="border-sky-400/60 bg-sky-400/10">{t('modeExplainer.flowMatchOver')}</Step>
        <Down label={t('modeExplainer.no')} />
        <span className="col-span-2" />
        <Step className="flex-col gap-0.5">
          {t('modeExplainer.ffaContinue')}
          <span className="font-normal leading-5 text-neutral-400">
            {t('modeExplainer.ffaRespawn')}
          </span>
        </Step>
        <span className="col-span-2" />
      </div>
    </>
  )
}

/** The picture of how a mode is played and won; no state of its own. */
export function RoundFormatExplainer({
  format,
  className
}: {
  format: ModeFormat
  className?: string
}): JSX.Element {
  return (
    <div className={twMerge('space-y-4 text-white', className)}>
      {format.kind === 'ffa' ? (
        <FreeForAll format={format} />
      ) : format.kind === 'firstTo' ? (
        <FirstTo format={format} />
      ) : (
        <Halves format={format} />
      )}
    </div>
  )
}
