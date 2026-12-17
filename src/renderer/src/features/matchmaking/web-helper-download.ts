import { partnerApiOrigin } from '../../../../web/partner-runtime'
import { MAC_STANDALONE_HELPER_VERSION } from '../../../../shared/web-helper-link'

export function helperDownload(file: string): string {
  return new URL('/web-helper/download/' + file, partnerApiOrigin()).href
}

export const macFile = `competitive16-web-helper-arm64-v${MAC_STANDALONE_HELPER_VERSION}.dmg`
