import { useEffect, useState, type JSX } from 'react'
import { LoaderCircle } from 'lucide-react'
import { MAC_STANDALONE_HELPER_VERSION } from '../../../../shared/web-helper-link'
import { Button, ButtonLink } from '../../components/ui/Button'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { useTranslation } from '../i18n/i18n'
import { useEffectiveLauncherTheme } from '../settings/use-effective-launcher-theme'
import { helperDownload, macFile } from './web-helper-download'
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
    files: [{ href: 'competitive16-web-helper.exe', label: 'Windows', arch: null }]
  },
  {
    id: 'linux',
    files: [
      { href: 'competitive16-web-helper-linux', label: 'Linux x64', arch: 'x64' },
      {
        href: 'competitive16-web-helper-linux-arm64',
        label: 'Linux ARM64',
        arch: 'arm64'
      }
    ]
  },
  {
    id: 'mac',
    files: [{ href: macFile, label: `macOS ${MAC_STANDALONE_HELPER_VERSION}`, arch: null }]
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
  const open = useWebHelperRequiredStore((state) => state.open)
  const close = useWebHelperRequiredStore((state) => state.close)
  const status = useWebHelperPromptStore((state) => state.status)
  const awaitingInstall = useWebHelperPromptStore((state) => state.awaitingInstall)
  const [downloadName, setDownloadName] = useState('competitive16-web-helper-v….exe')
  const targets = ownPlatforms().flatMap(({ files }) => files)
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
      className="max-w-md"
    >
      <div className="space-y-4 p-6 text-white sm:p-8">
        <h2 className="text-xl font-semibold">{t('webHelperRequired.title')}</h2>
        <p
          className="flex min-h-6 items-start gap-2 text-sm leading-6 text-neutral-300"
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
        <section className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
          {setupOpen ? (
            <WebHelperSetup instructionsOnly className="w-full" />
          ) : awaitingInstall ? (
            <p role="status" className="text-sm">
              {t('webHelperRequired.openFile', { file: downloadName })}
            </p>
          ) : (
            <>
              <h3 className="text-sm font-semibold">{t('webHelperRequired.howTo')}</h3>
              <div className="flex flex-wrap gap-2">
                {targets.map(({ href, label, arch }) => (
                  <ButtonLink
                    key={href}
                    variant="secondary"
                    className="h-auto min-h-9 px-3 py-1 text-xs"
                    href={helperDownload(href)}
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => {
                      const prompt = useWebHelperPromptStore.getState()
                      if (prompt.awaitingInstall) {
                        event.preventDefault()
                        void prompt.checkNative()
                      } else if (arch) void prompt.prepareSetup(arch)
                      else {
                        setDownloadName(
                          href === macFile ? macFile : 'competitive16-web-helper-v….exe'
                        )
                        prompt.awaitInstall()
                      }
                    }}
                  >
                    {t('webHelperRequired.download')}
                    {targets.length > 1 ? ` · ${label}` : ''}
                  </ButtonLink>
                ))}
              </div>
            </>
          )}
        </section>
      </div>
    </ModalDialog>
  )
}
