import { useEffect, useRef, type JSX } from 'react'
import { ClipboardList } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import type { MatchmakingMap } from '../../../../shared/matchmaking'
import { HelpTooltip } from '../../components/ui/HelpTooltip'
import { useTranslation } from '../i18n/i18n'
import { MatchmakingMapCard } from './MatchmakingMapCard'

/** The maps a room mode supports, as a scrolling column of artwork. */
export function RoomMapPicker({
  maps,
  selectedMapId,
  labelledBy,
  disabled,
  onSelect,
  className
}: {
  maps: MatchmakingMap[]
  selectedMapId: string
  labelledBy: string
  disabled: boolean
  onSelect: (mapId: string) => void
  className?: string
}): JSX.Element {
  const { t } = useTranslation()
  const listRef = useRef<HTMLDivElement>(null)
  const mapIds = maps.map((map) => map.id).join()
  // Bring the preselected map into view when the list opens or the mode changes it.
  useEffect(() => {
    const list = listRef.current
    const card = list?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!list || !card) return
    const offset = card.getBoundingClientRect().top - list.getBoundingClientRect().top
    list.scrollTop += offset - (list.clientHeight - card.offsetHeight) / 2
  }, [mapIds])

  return (
    <div
      ref={listRef}
      role="group"
      aria-labelledby={labelledBy}
      className={twMerge(
        'grid grid-cols-1 auto-rows-[8.5rem] content-start gap-2 overflow-x-hidden overflow-y-auto p-1',
        className
      )}
    >
      {/* A picked map the catalog dropped stays visible, so the draft never changes silently. */}
      {selectedMapId && !maps.some((map) => map.id === selectedMapId) && (
        <MatchmakingMapCard
          map={{
            id: selectedMapId,
            displayName: selectedMapId,
            game: '',
            previewUrl: null,
            feedbackEnabled: false,
            supportedModes: [],
            webModes: [],
            customModes: []
          }}
          selected
          disabled
          onSelect={() => undefined}
        />
      )}
      {maps.length === 0 && !selectedMapId && (
        <p className="flex items-center justify-center border border-white/10 px-4 text-center text-sm text-neutral-400">
          {t('legacy.customNoMaps')}
        </p>
      )}
      {maps.map((map) => (
        <div key={map.id} className="relative grid min-h-0">
          <MatchmakingMapCard
            map={map}
            selected={map.id === selectedMapId}
            disabled={disabled}
            onSelect={() => onSelect(map.id)}
            className={map.feedbackEnabled && map.id !== selectedMapId ? 'border-amber-200/50' : ''}
          />
          {map.feedbackEnabled && (
            // Beside the card, since a button cannot hold a second focusable control.
            <span
              className="absolute right-2 bottom-2 flex"
              onClick={() => {
                if (!disabled) onSelect(map.id)
              }}
            >
              <HelpTooltip text={t('matchmaking.reviewMaps')} placement="top">
                <span className="grid size-7 cursor-pointer place-items-center border border-amber-200/70 bg-black/75 text-amber-200">
                  <ClipboardList className="size-4" aria-hidden="true" />
                </span>
              </HelpTooltip>
            </span>
          )}
        </div>
      ))}
    </div>
  )
}
