import { useState, type JSX } from 'react'
import Select, { type SingleValue } from 'react-select'
import { useAuthStore } from '../auth/auth.store'
import { COUNTRY_OPTIONS, CountryFlag, type CountryOption } from '../../components/CountryFlag'
import { useTranslation } from '../i18n/i18n'
export function ProfileFlag(): JSX.Element {
  const { t } = useTranslation()
  const player = useAuthStore((state) => state.session?.player)
  const FLAG_HELP_OPTION: CountryOption = { code: '__help__', name: t('profile.flagHelp') }
  const REPRESENTING_FLAG_OPTIONS: CountryOption[] = [
    FLAG_HELP_OPTION,
    { code: '', name: t('profile.noFlag') },
    ...COUNTRY_OPTIONS
  ]
  const changeFlagCountryCode = useAuthStore((state) => state.changeFlagCountryCode)
  const [draftFlag, setDraftFlag] = useState<string | null>(null)
  const [savingFlag, setSavingFlag] = useState(false)
  const selectedFlag = draftFlag ?? player?.flagCountryCode ?? ''

  const handleFlagChange = async (option: SingleValue<CountryOption>): Promise<void> => {
    if (option?.code === FLAG_HELP_OPTION.code) return
    const flagCountryCode = option?.code ?? ''
    setDraftFlag(flagCountryCode)
    setSavingFlag(true)
    await changeFlagCountryCode(flagCountryCode || null)
    setDraftFlag(null)
    setSavingFlag(false)
  }

  return (
    <div className="w-[100px] shrink-0">
      <Select<CountryOption, false>
        inputId="representing-flag"
        aria-label={t('profile.flag')}
        unstyled
        isSearchable
        isDisabled={savingFlag}
        menuPlacement="auto"
        options={REPRESENTING_FLAG_OPTIONS}
        value={
          REPRESENTING_FLAG_OPTIONS.find((option) => option.code === selectedFlag) ??
          REPRESENTING_FLAG_OPTIONS[0]
        }
        getOptionLabel={(option) => option.name}
        getOptionValue={(option) => option.code}
        isOptionDisabled={(option) => option.code === FLAG_HELP_OPTION.code}
        onChange={(option) => void handleFlagChange(option)}
        formatOptionLabel={(option, { context }) =>
          context === 'value' ? (
            option.code ? (
              <CountryFlag code={option.code} className="h-4 w-6  object-cover" />
            ) : (
              <span
                className="h-4 w-6  border border-white/15 bg-white/5"
                aria-label={t('profile.noFlag')}
              />
            )
          ) : option.code === FLAG_HELP_OPTION.code ? (
            <span className="text-xs text-neutral-500">{option.name}</span>
          ) : (
            <span className="flex min-w-0 items-center gap-2.5">
              {option.code ? (
                <CountryFlag code={option.code} className="h-4 w-6 shrink-0  object-cover" />
              ) : (
                <span className="h-4 w-6 shrink-0  border border-white/15 bg-white/5" />
              )}
              <span className="truncate">{option.name}</span>
            </span>
          )
        }
        classNames={{
          control: ({ isFocused }) =>
            `select-control min-h-9 cursor-pointer border bg-neutral-900 text-sm transition ${
              isFocused
                ? 'border-accent ring-1 ring-accent/20'
                : 'border-white/15 hover:border-white/30'
            }`,
          valueContainer: () => 'justify-center px-2 py-1',
          input: () => 'text-white',
          singleValue: () => 'flex justify-center text-white',
          placeholder: () => 'text-neutral-500',
          indicatorsContainer: () => 'pr-1 text-neutral-400',
          dropdownIndicator: () => 'p-1 transition hover:text-white',
          indicatorSeparator: () => 'hidden',
          menu: () =>
            'z-50 mt-1 min-w-56 overflow-hidden border border-white/15 bg-neutral-950 shadow-2xl shadow-black/60',
          menuList: () => 'max-h-72 p-1',
          option: ({ isDisabled, isFocused, isSelected }) =>
            `px-3 py-2 text-sm transition ${
              isDisabled
                ? 'cursor-default border-b border-white/10 text-neutral-500'
                : isSelected
                  ? 'cursor-pointer bg-accent/15 text-accent-soft'
                  : isFocused
                    ? 'cursor-pointer bg-white/10 text-white'
                    : 'cursor-pointer text-neutral-200'
            }`,
          noOptionsMessage: () => 'px-3 py-4 text-sm text-neutral-500'
        }}
      />
    </div>
  )
}
