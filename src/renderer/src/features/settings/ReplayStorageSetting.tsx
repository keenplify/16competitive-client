import { useEffect, type JSX } from 'react'
import { toast } from 'react-toastify'
import { twMerge } from 'tailwind-merge'
import {
  DEFAULT_REPLAY_STORAGE,
  REPLAY_KEEP_DAYS,
  REPLAY_STORAGE_LIMITS,
  type ReplayStoragePreference
} from '../../../../shared/replay-viewer'
import { SelectField } from '../../components/ui/SelectField'
import { useTranslation } from '../i18n/i18n'
import { useReplayStorageStore } from '../replay-viewer/replay-storage.store'

/** How long watched replays stay on this device, and at what storage use the oldest go. */
export function ReplayStorageSetting({ className }: { className?: string }): JSX.Element {
  const { t } = useTranslation()
  const status = useReplayStorageStore((state) => state.status)
  const saving = useReplayStorageStore((state) => state.saving)
  const preference = status?.preference ?? DEFAULT_REPLAY_STORAGE
  const used = status?.usedPercent ?? null
  // Red at or over the limit, orange within ten points of it.
  const tone =
    used !== null && used >= preference.storageLimitPercent
      ? { bar: 'bg-red-500', text: 'text-red-300' }
      : used !== null && used >= preference.storageLimitPercent - 10
        ? { bar: 'bg-orange-400', text: 'text-orange-300' }
        : { bar: 'bg-emerald-500', text: 'text-neutral-400' }

  useEffect(() => {
    void useReplayStorageStore.getState().load()
  }, [])

  const save = async (change: Partial<ReplayStoragePreference>): Promise<void> => {
    const toastId = toast.loading(t('replayStorage.saving'))
    try {
      await useReplayStorageStore.getState().save(change)
      toast.update(toastId, {
        render: t('replayStorage.saved'),
        type: 'success',
        isLoading: false,
        autoClose: 3000
      })
    } catch {
      toast.update(toastId, {
        render: t('replayStorage.failed'),
        type: 'error',
        isLoading: false,
        autoClose: 5000
      })
    }
  }

  return (
    <section
      className={twMerge('mt-5 border border-white/10 bg-neutral-900/90 p-5 sm:p-7', className)}
    >
      <h3 className="text-lg font-semibold">{t('replayStorage.title')}</h3>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-neutral-400">
        {t('replayStorage.description')}
      </p>
      <div className="mt-4 grid max-w-2xl gap-4 sm:grid-cols-2">
        <SelectField
          label={t('replayStorage.keepFor')}
          value={preference.keepDays}
          disabled={!status || saving}
          onChange={(event) => void save({ keepDays: Number(event.currentTarget.value) })}
        >
          {REPLAY_KEEP_DAYS.map((days) => (
            <option key={days} value={days}>
              {t('replayStorage.days', { count: days })}
            </option>
          ))}
        </SelectField>
        <SelectField
          label={t('replayStorage.limit')}
          value={preference.storageLimitPercent}
          disabled={!status || saving}
          onChange={(event) =>
            void save({ storageLimitPercent: Number(event.currentTarget.value) })
          }
        >
          {REPLAY_STORAGE_LIMITS.map((percent) => (
            <option key={percent} value={percent}>
              {t('replayStorage.percentFull', { count: percent })}
            </option>
          ))}
        </SelectField>
      </div>
      {/* Fixed height, so the card does not move while the status loads. */}
      <div className="mt-4 h-10 max-w-2xl" aria-live="polite">
        {status && used !== null && (
          <>
            <div
              className="relative h-2 bg-black/50"
              role="progressbar"
              aria-label={t('replayStorage.usedNow', { count: used })}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={used}
            >
              <div className={twMerge('h-full', tone.bar)} style={{ width: `${used}%` }} />
              {/* The player's limit, where the oldest replays start to go. */}
              <span
                className="absolute -top-1 h-4 w-px bg-white/70"
                style={{ left: `${preference.storageLimitPercent}%` }}
                aria-hidden="true"
              />
            </div>
            <p className={twMerge('mt-2 text-xs', tone.text)}>
              {t('replayStorage.usedNow', { count: used })}
            </p>
          </>
        )}
        {status && used === null && (
          <p className="text-xs text-neutral-500">{t('replayStorage.usedUnknown')}</p>
        )}
      </div>
    </section>
  )
}
