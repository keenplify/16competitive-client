import { ensureStickerArtwork, useInventoryStore } from '../inventory/inventory.store'
import { useEffect, useState } from 'react'
import type { CaseKind, CaseListing } from '../../../../shared/cases'
import caseImage from './media/case-preview.png'
import keyImage from './media/case-key.png'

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
  const coverPath = kind === 'CASE' && !item.caseIcon ? item.stickerCover : undefined
  const cover = useInventoryStore((state) => (coverPath ? state.images[coverPath] : undefined))
  useEffect(() => {
    if (coverPath) void ensureStickerArtwork(coverPath).catch(() => undefined)
  }, [coverPath])
  const fallback = kind === 'CASE' ? (cover ?? caseImage) : keyImage
  return (
    <img
      alt=""
      className={className}
      src={artwork && failed !== artwork ? artwork : fallback}
      onError={() => setFailed(artwork)}
    />
  )
}
