import { useRef, type FormEvent, type JSX, type ReactNode } from 'react'
import { LockKeyhole, Map as MapIcon, SlidersHorizontal, Swords } from 'lucide-react'
import { twMerge } from 'tailwind-merge'
import type { MatchmakingMap } from '../../../../shared/matchmaking'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { ModalHeader } from '../../components/ui/ModalHeader'
import { useTranslation } from '../i18n/i18n'
import { CustomGameModeHelp } from './CustomGameModeHelp'
import { CustomGameModeList } from './CustomGameModeList'
import { customModeName } from './custom-mode-name'
import { localMapPreviews } from './map-previews'
import { RoomMapPicker } from './RoomMapPicker'
import { backendMode, type RoomModeChoice } from './winter-ffa-label'

const headingClass =
  'flex h-9 shrink-0 items-center gap-2 text-xs font-semibold tracking-wide text-neutral-300 uppercase'
const columnClass = 'flex min-w-0 shrink-0 flex-col gap-2 p-4 md:min-h-0 md:flex-1 md:basis-0'
const fieldClass =
  'h-11 w-full min-w-0 rounded-none border border-white/15 bg-black/60 px-3 text-sm text-white outline-none transition focus:border-sky-400'

interface RoomEditorDialogProps {
  idPrefix: string
  title: string
  description: string
  closeLabel: string
  busy: boolean
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  name: string
  /** Set where the room must keep a name; Create Room falls back to a default one. */
  nameMinLength?: number
  onNameChange: (name: string) => void
  password: string
  passwordMinLength?: number
  passwordPlaceholder: string
  passwordHint?: string
  onPasswordChange: (password: string) => void
  notice?: ReactNode
  mode: RoomModeChoice
  choices: readonly RoomModeChoice[]
  disabledChoices: readonly RoomModeChoice[]
  raceToFiveIsNoBet: boolean
  showBetRule: boolean
  needsBetChoice: boolean
  onModeChange: (mode: RoomModeChoice) => void
  /** The maps the picked mode supports. */
  maps: MatchmakingMap[]
  selectedMapId: string
  onMapChange: (mapId: string) => void
  rules: ReactNode
  bet?: ReactNode
  error: ReactNode
  actions: ReactNode
}

/** The mode, map and rules columns shared by Create Room and Room Settings. */
export function RoomEditorDialog({
  idPrefix,
  title,
  description,
  closeLabel,
  busy,
  onClose,
  onSubmit,
  name,
  nameMinLength,
  onNameChange,
  password,
  passwordMinLength,
  passwordPlaceholder,
  passwordHint,
  onPasswordChange,
  notice,
  mode,
  choices,
  disabledChoices,
  raceToFiveIsNoBet,
  showBetRule,
  needsBetChoice,
  onModeChange,
  maps,
  selectedMapId,
  onMapChange,
  rules,
  bet,
  error,
  actions
}: RoomEditorDialogProps): JSX.Element {
  const { t } = useTranslation()
  const titleRef = useRef<HTMLInputElement>(null)
  const artwork =
    maps.find((map) => map.id === selectedMapId)?.previewUrl ?? localMapPreviews[selectedMapId]

  return (
    <ModalDialog
      open
      vguiTitlebar={false}
      onClose={() => {
        if (!busy) onClose()
      }}
      className="custom-room-dialog flex h-[min(48rem,calc(100dvh-2rem))] w-[calc(100%-2rem)] max-w-7xl flex-col overflow-hidden border border-white/20 bg-[#09090b] shadow-2xl outline-none"
      tabIndex={-1}
      initialFocusRef={titleRef}
      labelledBy={`${idPrefix}-title`}
      describedBy={`${idPrefix}-description`}
    >
      {/* The chosen map's artwork behind the header changes with the selection. */}
      {artwork && (
        <div
          key={artwork}
          aria-hidden="true"
          className="room-editor-artwork pointer-events-none absolute inset-x-0 top-0 h-48 bg-cover bg-center"
          style={{ backgroundImage: `url(${JSON.stringify(artwork)})` }}
        />
      )}
      <ModalHeader
        className="relative shrink-0 border-b-0 pb-0"
        title={title}
        titleId={`${idPrefix}-title`}
        description={description}
        descriptionId={`${idPrefix}-description`}
        closeLabel={closeLabel}
        busy={busy}
        onClose={onClose}
      />

      <form
        className="room-settings-form relative flex min-h-0 flex-1 flex-col"
        onSubmit={onSubmit}
      >
        <div className="grid shrink-0 gap-x-3 gap-y-2 px-6 pt-3 pb-4 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <input
            ref={titleRef}
            className={twMerge(fieldClass, 'text-base font-semibold')}
            value={name}
            disabled={busy}
            required={nameMinLength !== undefined}
            minLength={nameMinLength}
            maxLength={48}
            spellCheck={false}
            aria-label={t('customRoom.title')}
            placeholder={t('customRoom.title')}
            onChange={(event) => onNameChange(event.target.value)}
          />
          <div className="relative min-w-0">
            <LockKeyhole
              className={twMerge(
                'pointer-events-none absolute top-3.5 left-3 z-10 size-4 text-neutral-500',
                password && 'text-sky-300'
              )}
              aria-hidden="true"
            />
            <input
              className={twMerge(fieldClass, 'pl-10')}
              value={password}
              disabled={busy}
              minLength={passwordMinLength}
              maxLength={64}
              type="password"
              autoComplete="new-password"
              aria-label={t('customRoom.password')}
              aria-describedby={passwordHint ? `${idPrefix}-password-hint` : undefined}
              placeholder={passwordPlaceholder}
              onChange={(event) => onPasswordChange(event.target.value)}
            />
          </div>
          {passwordHint && (
            <p
              id={`${idPrefix}-password-hint`}
              className="text-xs leading-4 text-neutral-300 sm:col-start-2"
            >
              {passwordHint}
            </p>
          )}
        </div>
        {notice}

        {/* Side by side each column scrolls alone; stacked on narrow windows, the body scrolls. */}
        <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto border-t border-white/15 bg-black/30 md:flex-row md:divide-x md:divide-white/10 md:overflow-hidden">
          <section className={twMerge(columnClass, 'md:w-52 md:flex-none lg:w-68')}>
            <div className={headingClass}>
              <Swords className="size-4 text-sky-300" aria-hidden="true" />
              <h3 id={`${idPrefix}-mode`}>{t('customRoom.mode')}</h3>
              <CustomGameModeHelp
                mode={mode}
                modeName={customModeName(mode, t, choices, raceToFiveIsNoBet)}
              />
            </div>
            <CustomGameModeList
              mode={mode}
              choices={choices}
              disabledChoices={disabledChoices}
              labelledBy={`${idPrefix}-mode`}
              describedBy={showBetRule ? `${idPrefix}-bet-rule` : undefined}
              raceToFiveIsNoBet={raceToFiveIsNoBet}
              disabled={busy}
              className="overflow-x-hidden md:min-h-0 md:flex-1 md:overflow-y-auto"
              onChange={onModeChange}
            />
            {/* Reserved while the rule applies, so switching modes never shifts the list. */}
            {showBetRule && (
              <p
                id={`${idPrefix}-bet-rule`}
                className="min-h-16 shrink-0 text-xs leading-4 text-neutral-400"
              >
                {needsBetChoice ? (
                  <span className="text-amber-200">{t('customRoom.chooseBetForFormat')}</span>
                ) : backendMode(mode) === 'cs13_3v3' ? (
                  t('customRoom.raceToFiveNeedsBet')
                ) : (
                  ''
                )}
              </p>
            )}
          </section>

          <section className={columnClass}>
            <div className={headingClass}>
              <MapIcon className="size-4 text-sky-300" aria-hidden="true" />
              <h3 id={`${idPrefix}-map`}>{t('customRoom.map')}</h3>
            </div>
            <RoomMapPicker
              maps={maps}
              selectedMapId={selectedMapId}
              labelledBy={`${idPrefix}-map`}
              disabled={busy}
              onSelect={onMapChange}
              className="h-80 md:h-auto md:min-h-0 md:flex-1"
            />
          </section>

          <section className={twMerge(columnClass, 'overflow-x-hidden md:overflow-y-auto')}>
            <div className={headingClass}>
              <SlidersHorizontal className="size-4 text-sky-300" aria-hidden="true" />
              <h3>{t('customRoom.rules')}</h3>
            </div>
            <div className="overflow-x-hidden md:min-h-40 md:flex-1 md:overflow-y-auto md:pr-1">
              {rules}
            </div>
            {/* Below the scrolling rules, so a community's bets are always in view. */}
            {bet}
          </section>
        </div>

        <footer className="room-settings-footer flex shrink-0 items-center gap-3 border-t border-white/15 px-6 py-4">
          <p
            className="h-10 min-w-0 flex-1 overflow-y-auto text-sm leading-5 text-red-400"
            aria-live="polite"
          >
            {error}
          </p>
          {actions}
        </footer>
      </form>
    </ModalDialog>
  )
}
