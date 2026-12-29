import { useEffect, useId, useRef, useState } from 'react'
import { toast } from 'react-toastify'
import { twMerge } from 'tailwind-merge'
import { Button } from '../../components/ui/Button'
import { useTranslation } from '../i18n/i18n'
import { useAuthStore } from '../auth/auth.store'
import {
  cvarRanges,
  MAX_SAVED_CVARS,
  parseGoldsrcCvars,
  wholeNumberCvars
} from '../../../../shared/goldsrc-cvars'

const inputClass =
  'h-10 w-full rounded-none border border-white/20 bg-neutral-950 px-3 font-mono aria-invalid:border-red-500! aria-invalid:text-red-400!'
const names = Object.keys(cvarRanges)
const AUTOSAVE_MS = 800
const SAVE_TOAST = 'goldsrc-cvars-save'

type Cvars = Record<string, number>
/** `edited` stays true until the typed value has been handed to a save. */
interface Draft {
  name: string
  raw: string
  /** The number field holds text that is not a number, which it reports as empty. */
  notNumber: boolean
  edited: boolean
}

function isValid({ name, raw }: Draft): boolean {
  if (!names.includes(name) || raw.trim() === '') return false
  try {
    parseGoldsrcCvars({ [name]: Number(raw) })
    return true
  } catch {
    return false
  }
}

export function GoldsrcSettings({ className }: { className?: string }) {
  const playerId = useAuthStore((state) => state.session?.player.id)
  return playerId ? <Editor key={playerId} playerId={playerId} className={className} /> : null
}

function Editor({ playerId, className }: { playerId: string; className?: string }) {
  const { t } = useTranslation()
  const list = useId()
  const messageId = useId()
  const [profile, setProfile] = useState<Cvars | null>(null)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [draft, setDraft] = useState<Draft>({ name: '', raw: '', notNumber: false, edited: false })
  const [nameLeft, setNameLeft] = useState(false)
  // Saves send the whole profile, so they run one at a time on the latest one.
  const saved = useRef<Cvars | null>(null)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const timer = useRef<number | undefined>(undefined)
  const pending = useRef<Draft | null>(null)

  const known = names.includes(draft.name)
  const nameInvalid =
    draft.name !== '' && !known && (nameLeft || !names.some((key) => key.includes(draft.name)))
  const valueInvalid = known && (draft.notNumber || (draft.raw !== '' && !isValid(draft)))
  const overLimit =
    known &&
    !valueInvalid &&
    draft.raw !== '' &&
    profile !== null &&
    !(draft.name in profile) &&
    Object.keys(profile).length >= MAX_SAVED_CVARS
  // The browser lists matches in this order, so Tab fills in the first one it shows.
  const suggestions = [
    ...names.filter((key) => key.startsWith(draft.name)),
    ...names.filter((key) => !key.startsWith(draft.name))
  ]
  const suggestion =
    draft.name === '' || known ? undefined : suggestions.find((key) => key.includes(draft.name))
  const [min, max] = known ? cvarRanges[draft.name] : [0, 0]
  const message = nameInvalid
    ? t('settings.cvars.unknown')
    : valueInvalid
      ? t(wholeNumberCvars.has(draft.name) ? 'settings.cvars.wholeRange' : 'settings.cvars.range', {
          min,
          max
        })
      : overLimit
        ? t('settings.cvars.limit', { max: MAX_SAVED_CVARS })
        : ''

  useEffect(() => {
    let active = true
    window.api.gameSettings
      .getCvars()
      .then((result) => {
        if (!active) return
        saved.current = result
        setProfile(result)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [])

  function save(change: (current: Cvars) => Cvars) {
    queue.current = queue.current.then(async () => {
      const current = saved.current
      // A queued save must never reach another account.
      if (!current || useAuthStore.getState().session?.player.id !== playerId) return
      const next = change(current)
      const keys = Object.keys(next)
      if (keys.length > MAX_SAVED_CVARS) return
      if (
        keys.length === Object.keys(current).length &&
        keys.every((key) => next[key] === current[key])
      )
        return
      // One toast for all autosaves, so typing does not stack them.
      if (toast.isActive(SAVE_TOAST))
        toast.update(SAVE_TOAST, {
          render: t('gameSetup.pending'),
          type: 'default',
          isLoading: true,
          autoClose: false
        })
      else toast.loading(t('gameSetup.pending'), { toastId: SAVE_TOAST })
      try {
        saved.current = await window.api.gameSettings.saveCvars(next)
        setProfile(saved.current)
        toast.update(SAVE_TOAST, {
          render: t('gameSetup.done'),
          type: 'success',
          isLoading: false,
          autoClose: 3000
        })
      } catch {
        toast.update(SAVE_TOAST, {
          render: t('settings.cvars.error'),
          type: 'error',
          isLoading: false,
          autoClose: 5000
        })
        // Leaving the field or pressing Enter tries this value again.
        setDraft((value) => ({ ...value, edited: true }))
      }
    })
  }

  function commit(value: Draft) {
    window.clearTimeout(timer.current)
    pending.current = null
    if (!value.edited || !isValid(value)) return
    setDraft((latest) =>
      latest.name === value.name && latest.raw === value.raw ? { ...latest, edited: false } : latest
    )
    save((current) => ({ ...current, [value.name]: Number(value.raw) }))
  }

  function editValue(input: HTMLInputElement) {
    const next = {
      ...draft,
      raw: input.value,
      notNumber: input.validity.badInput,
      edited: true
    }
    setDraft(next)
    window.clearTimeout(timer.current)
    pending.current = next
    timer.current = window.setTimeout(() => commit(next), AUTOSAVE_MS)
  }

  function choose(name: string) {
    window.clearTimeout(timer.current)
    pending.current = null
    setNameLeft(false)
    const existing = profile && names.includes(name) ? profile[name] : undefined
    if (existing !== undefined)
      setDraft({ name, raw: String(existing), notNumber: false, edited: false })
    // Keep a value typed before any cvar was chosen, but never carry one between cvars.
    else
      setDraft((value) =>
        value.edited && !names.includes(value.name)
          ? { ...value, name }
          : { name, raw: '', notNumber: false, edited: false }
      )
  }

  const commitRef = useRef(commit)
  useEffect(() => {
    commitRef.current = commit
  })
  // Leaving Settings straight after typing still saves the value.
  useEffect(
    () => () => {
      if (pending.current) commitRef.current(pending.current)
    },
    []
  )

  async function reload() {
    setLoading(true)
    const id = toast.loading(t('settings.cvars.loading'))
    try {
      saved.current = await window.api.gameSettings.getCvars()
      setProfile(saved.current)
      setFailed(false)
      toast.update(id, {
        render: t('settings.cvars.loaded'),
        type: 'success',
        isLoading: false,
        autoClose: 3000
      })
    } catch {
      toast.update(id, {
        render: t('settings.cvars.error'),
        type: 'error',
        isLoading: false,
        autoClose: 5000
      })
    } finally {
      setLoading(false)
    }
  }

  return (
    <section
      className={twMerge('space-y-3 border border-white/10 bg-neutral-900/90 p-5', className)}
    >
      <h3 className="text-lg font-semibold">{t('settings.cvars.title')}</h3>
      <p className="text-sm text-neutral-400">{t('settings.cvars.help')}</p>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] sm:items-end">
        <label>
          {t('settings.cvars.name')}
          <input
            className={inputClass}
            list={list}
            maxLength={32}
            placeholder="cl_forwardspeed"
            value={draft.name}
            spellCheck={false}
            aria-invalid={nameInvalid}
            aria-describedby={messageId}
            onChange={(event) => choose(event.target.value.trim().toLowerCase())}
            onBlur={() => {
              setNameLeft(true)
              commit(draft)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commit(draft)
              // Tab still moves on to the value, with the first suggestion filled in.
              if (event.key === 'Tab' && !event.shiftKey && suggestion) choose(suggestion)
            }}
          />
        </label>
        <datalist id={list}>
          {suggestions.map((key) => (
            <option key={key} value={key} />
          ))}
        </datalist>
        <label>
          {t('settings.cvars.value')}
          <input
            className={inputClass}
            type="number"
            step="any"
            placeholder={known ? cvarRanges[draft.name].join(' – ') : '400'}
            value={draft.raw}
            disabled={!profile}
            aria-invalid={valueInvalid || overLimit}
            aria-describedby={messageId}
            onChange={(event) => editValue(event.currentTarget)}
            onBlur={() => commit(draft)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commit(draft)
            }}
          />
        </label>
      </div>
      <p id={messageId} className="h-6 truncate text-sm leading-6 text-red-400" role="status">
        {message}
      </p>
      <div className="h-24 overflow-auto" aria-live="polite">
        {!profile &&
          (failed ? (
            <div>
              {t('settings.cvars.error')}{' '}
              <Button variant="secondary" disabled={loading} onClick={() => void reload()}>
                {t('settings.cvars.retry')}
              </Button>
            </div>
          ) : (
            t('settings.cvars.loading')
          ))}
        {Object.entries(profile ?? {}).map(([key, n]) => (
          <div key={key} className="flex items-center justify-between border-b border-white/10">
            <Button variant="ghost" onClick={() => choose(key)}>
              <code>
                {key} {n}
              </code>
            </Button>
            <Button
              variant="ghost"
              aria-label={t('settings.cvars.remove') + ' ' + key}
              onClick={() =>
                save((current) => {
                  const next = { ...current }
                  delete next[key]
                  return next
                })
              }
            >
              {t('settings.cvars.remove')}
            </Button>
          </div>
        ))}
      </div>
    </section>
  )
}
