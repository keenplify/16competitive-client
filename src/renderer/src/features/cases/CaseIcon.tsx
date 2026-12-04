import { ensureStickerArtwork, useInventoryStore } from '../inventory/inventory.store'
import { useEffect, useState } from 'react'
import type { CaseKind, CaseListing } from '../../../../shared/cases'
import caseImage from './media/case-preview.png'
import keyImage from './media/case-key.png'
import caseBase from './media/sticker-case-base.png'
import keyBase from './media/sticker-key-base.png'

export function CaseIcon({
  item,
  kind,
  className
}: {
  item: Pick<CaseListing, 'caseIcon' | 'keyIcon' | 'stickerCover'>
  kind: CaseKind
  className?: string
}) {
  const [failed, setFailed] = useState<string>()
  const artwork = kind === 'CASE' ? item.caseIcon : item.keyIcon
  const coverPath = artwork && failed !== artwork ? undefined : item.stickerCover
  const cover = useInventoryStore((state) => (coverPath ? state.images[coverPath] : undefined))
  useEffect(() => {
    if (coverPath) void ensureStickerArtwork(coverPath).catch(() => undefined)
  }, [coverPath])
  const isCase = kind === 'CASE'
  if (coverPath) {
    return (
      <svg
        aria-hidden="true"
        className={'case-composite-icon ' + (className ?? '')}
        viewBox={isCase ? '0 0 403 302' : '0 0 300 260'}
      >
        <image
          href={isCase ? caseBase : keyBase}
          width={isCase ? 403 : 300}
          height={isCase ? 302 : 260}
        />
        {cover && (
          <image
            href={cover}
            width={isCase ? 90 : 62}
            height={isCase ? 90 : 62}
            transform={isCase ? 'matrix(1 .16 0 .94 112 143)' : 'translate(146 59)'}
          />
        )}
      </svg>
    )
  }
  const fallback = kind === 'CASE' ? caseImage : keyImage
  return (
    <img
      alt=""
      className={className}
      src={artwork && failed !== artwork ? artwork : fallback}
      onError={() => setFailed(artwork)}
    />
  )
}
