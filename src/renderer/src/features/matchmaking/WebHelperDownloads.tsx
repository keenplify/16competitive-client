import { isMacWebPlay, MAC_STANDALONE_HELPER_VERSION } from '../../../../shared/web-helper-link'
import type { JSX } from 'react'
import { ButtonLink } from '../../components/ui/Button'
import { useTranslation } from '../i18n/i18n'

const releases = 'https://github.com/keenplify/16competitive-client/releases'
export const helperRelease = `${releases}/latest/download/`
export const macRelease = `${releases}/download/mac-helper-v${MAC_STANDALONE_HELPER_VERSION}/competitive16-web-helper-arm64.dmg`

export function WebHelperDownloads({
  onDownload
}: {
  onDownload?: (arch: 'x64' | 'arm64' | null) => void
}): JSX.Element {
  const { t } = useTranslation()
  if (isMacWebPlay())
    return (
      <ButtonLink variant="primary" href={macRelease}>
        Download Mac Web Helper (unnotarized preview)
      </ButtonLink>
    )
  return (
    <>
      {(navigator.platform.toLowerCase().includes('win')
        ? [{ file: 'competitive16-web-helper.exe', arch: null }]
        : [
            { file: 'competitive16-web-helper-linux', arch: 'x64' as const },
            { file: 'competitive16-web-helper-linux-arm64', arch: 'arm64' as const }
          ]
      ).map(({ file, arch }) => (
        <ButtonLink
          key={file}
          variant="primary"
          className="h-auto min-h-11 py-2 text-center"
          href={`${helperRelease}${file}`}
          download
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            onDownload?.(arch)
          }}
        >
          {t('webHelper.download')}
          {arch ? ` · Linux ${arch === 'x64' ? 'x64' : 'ARM64'}` : ''}
        </ButtonLink>
      ))}
    </>
  )
}
