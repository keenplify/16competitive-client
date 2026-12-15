import { useEffect, type JSX } from 'react'
import { LoaderCircle } from 'lucide-react'
import { MAC_STANDALONE_HELPER_VERSION } from '../../../../shared/web-helper-link'
import { Button, ButtonLink } from '../../components/ui/Button'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { useTranslation } from '../i18n/i18n'
import { useAppName } from '../partner-branding/partner-identity'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { useEffectiveLauncherTheme } from '../settings/use-effective-launcher-theme'
import { helperRelease, macRelease } from './WebHelperDownloads'
import { useWebHelperPromptStore } from './web-helper-prompt.store'
import { useWebHelperRequiredStore } from './web-helper-required.store'
import { WebHelperSetup } from './WebHelperSetup'

type Arch = 'x64' | 'arm64' | null

const platforms: {
  id: 'windows' | 'linux' | 'mac'
  files: { href: string; label: string; arch: Arch }[]
}[] = [
  {
    id: 'windows',
    files: [{ href: `${helperRelease}competitive16-web-helper.exe`, label: 'Windows', arch: null }]
  },
  {
    id: 'linux',
    files: [
      { href: `${helperRelease}competitive16-web-helper-linux`, label: 'Linux x64', arch: 'x64' },
      {
        href: `${helperRelease}competitive16-web-helper-linux-arm64`,
        label: 'Linux ARM64',
        arch: 'arm64'
      }
    ]
  },
  {
    id: 'mac',
    files: [{ href: macRelease, label: `macOS ${MAC_STANDALONE_HELPER_VERSION}`, arch: null }]
  }
]

/**
 * Shown when a community requires the Web Helper and a web player tries to queue or use a
 * custom room without it. It closes itself as soon as the helper is found.
 */
/** Only the player's own system; every system when it cannot be told (a phone, say). */
function ownPlatforms(): typeof platforms {
  const system = `${navigator.platform} ${navigator.userAgent}`
  const own = /android|iphone|ipad/i.test(system)
    ? null
    : /win/i.test(navigator.platform)
      ? 'windows'
      : /mac/i.test(navigator.platform)
        ? 'mac'
        : /linux/i.test(system)
          ? 'linux'
          : null
  return own ? platforms.filter(({ id }) => id === own) : platforms
}

export function WebHelperRequiredDialog(): JSX.Element {
  const { t } = useTranslation()
  const theme = useEffectiveLauncherTheme()
  const appName = useAppName()
  const community =
    usePartnerBrandingStore((state) => state.branding?.communityName) ??
    appName ??
    '1.6 Competitive'
  const open = useWebHelperRequiredStore((state) => state.open)
  const close = useWebHelperRequiredStore((state) => state.close)
  const status = useWebHelperPromptStore((state) => state.status)
  const setupOpen = useWebHelperPromptStore((state) => state.setupOpen)
  useEffect(() => {
    if (!open) return undefined
    // Players install the helper in another window and come back to this one.
    const recheck = (): void => {
      const state = useWebHelperPromptStore.getState()
      if (state.status !== 'checking' && !state.setupOpen) void state.checkNative()
    }
    window.addEventListener('focus', recheck)
    return () => window.removeEventListener('focus', recheck)
  }, [open])
  const statusText =
    status === 'checking'
      ? t('webHelperRequired.searching')
      : status === 'outdated-rust' || status === 'outdated-electron'
        ? t('webHelper.rustOutdated')
        : status === 'unavailable'
          ? t('webHelperRequired.missing')
          : ' '
  return (
    <ModalDialog
      open={open}
      onClose={close}
      label={t('webHelperRequired.title')}
      role="alertdialog"
      className="max-w-xl"
    >
      <div className="space-y-4 p-6 text-white sm:p-8">
        <h2 className="text-xl font-semibold">{t('webHelperRequired.title')}</h2>
        <p className="text-sm leading-6 text-neutral-200">
          {t('webHelperRequired.body', { community })}
        </p>
        <p
          className="flex min-h-12 items-start gap-2 text-sm leading-6 text-neutral-300"
          role="status"
        >
          <LoaderCircle
            className={`mt-1 size-4 shrink-0 ${status === 'checking' ? 'animate-spin' : 'invisible'}`}
            aria-hidden="true"
          />
          <span>{statusText}</span>
        </p>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="primary"
            className="min-w-36"
            disabled={status === 'checking'}
            onClick={() => void useWebHelperPromptStore.getState().checkNative()}
          >
            {t('webHelperRequired.check')}
          </Button>
          {theme !== 'vgui2' && (
            <Button variant="secondary" className="min-w-28" onClick={close}>
              {t('webHelperRequired.close')}
            </Button>
          )}
        </div>
        <section className="border-t border-white/10 pt-4">
          <h3 className="text-sm font-semibold">{t('webHelperRequired.howTo')}</h3>
          {setupOpen ? (
            <WebHelperSetup instructionsOnly className="mt-3" />
          ) : (
            <ul className="mt-3 space-y-3">
              {ownPlatforms().map(({ id, files }) => (
                <li key={id} className="flex flex-wrap items-center justify-between gap-3">
                  <p className="min-w-0 flex-1 basis-64 text-sm leading-6 text-neutral-300">
                    {t(`webHelperRequired.${id}`)}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {files.map(({ href, label, arch }) => (
                      <ButtonLink
                        key={href}
                        variant="secondary"
                        className="h-auto min-h-9 px-3 py-1 text-xs"
                        href={href}
                        download
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          const prompt = useWebHelperPromptStore.getState()
                          if (arch) void prompt.prepareSetup(arch)
                          else prompt.awaitInstall()
                        }}
                      >
                        {t('webHelperRequired.download')} · {label}
                      </ButtonLink>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </ModalDialog>
  )
}
