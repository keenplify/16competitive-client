import { useState } from 'react'
import type { CaseKind, CaseListing } from '../../../../shared/cases'
import caseImage from './media/case-preview.png'
import keyImage from './media/case-key.png'

export function CaseIcon({
  item,
  kind,
  className
}: {
  item: Pick<CaseListing, 'caseIcon' | 'keyIcon'>
  kind: CaseKind
  className?: string
}) {
  const [failed, setFailed] = useState<string>()
  const artwork = kind === 'CASE' ? item.caseIcon : item.keyIcon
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
