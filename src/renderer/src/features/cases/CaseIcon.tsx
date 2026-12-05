import { ensureStickerArtwork, useInventoryStore } from '../inventory/inventory.store'
import { useEffect, useId, useRef, useState } from 'react'
import type { CaseKind, CaseListing } from '../../../../shared/cases'
import caseImage from './media/case-preview.png'
import keyImage from './media/case-key.png'
import paperMask from './media/paper-mask.png'
import paperStrips from './media/paper-strips.json'
import capsuleShell from './media/sticker-capsule.webp'
import caseBase from './media/sticker-case-base.png'
import keyBase from './media/sticker-key-base.png'

export function CaseIcon({
  item,
  kind,
  className
}: {
  item: Pick<
    CaseListing,
    | 'caseIcon'
    | 'keyIcon'
    | 'stickerCover'
    | 'capsule'
    | 'capsuleLocked'
    | 'capsuleShell'
    | 'emblemIcon'
  >
  kind: CaseKind
  className?: string
}) {
  const printId = useId()
  const [failed, setFailed] = useState<string>()
  const artwork = kind === 'CASE' ? item.caseIcon : item.keyIcon
  const capsule = kind === 'CASE' && item.capsule
  const emblem = capsule && item.emblemIcon !== failed ? item.emblemIcon : undefined
  const emblemImage = useRef<SVGImageElement>(null)
  useEffect(() => {
    const image = emblemImage.current
    if (!image || !emblem) return
    const onError = () => setFailed(emblem)
    image.addEventListener('error', onError)
    return () => image.removeEventListener('error', onError)
  }, [emblem, artwork, failed])
  const coverPath = capsule
    ? emblem
      ? undefined
      : item.stickerCover
    : artwork && failed !== artwork
      ? undefined
      : item.stickerCover
  const cover = useInventoryStore((state) => (coverPath ? state.images[coverPath] : undefined))
  useEffect(() => {
    if (coverPath) void ensureStickerArtwork(coverPath).catch(() => undefined)
  }, [coverPath])
  const isCase = kind === 'CASE'
  if (capsule && item.capsuleLocked && artwork && failed !== artwork) {
    return <img alt="" className={className} src={artwork} onError={() => setFailed(artwork)} />
  }
  if (capsule) {
    return (
      <svg
        aria-hidden="true"
        className={'case-composite-icon ' + (className ?? '')}
        viewBox="0 0 512 512"
      >
        <image href={item.capsuleShell || capsuleShell} width="512" height="512" />
        {(emblem || cover) && (
          <g opacity=".92" mask={`url(#${printId}-sheet)`}>
            <defs>
              <mask
                id={printId + '-sheet'}
                maskUnits="userSpaceOnUse"
                x="0"
                y="0"
                width="512"
                height="512"
              >
                <image width="512" height="512" href={paperMask} />
              </mask>
              <image
                id={printId}
                href={emblem || cover}
                width={paperStrips.length}
                height={paperStrips.length}
                ref={emblemImage}
              />
            </defs>
            {paperStrips.map((matrix, i) => (
              <g key={i} transform={`matrix(${matrix.join(' ')})`}>
                <svg
                  width="1.5"
                  height="1"
                  viewBox={`${i} 0 1.5 ${paperStrips.length}`}
                  preserveAspectRatio="none"
                  overflow="hidden"
                >
                  <use href={`#${printId}`} />
                </svg>
              </g>
            ))}
          </g>
        )}
      </svg>
    )
  }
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
