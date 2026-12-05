import { imageData } from './inventory.store'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Sticker } from 'lucide-react'
import { useTranslation } from '../i18n/i18n'
import labels from '../skins/skin-preview-translations.json'
import catalog from '../../libs/web-hlmv/lib/native-sticker-finishes.json'
import { chromeTexture } from '../../libs/web-hlmv/lib/sticker-finishes'
import './rotatable-sticker.css'

const finishes: Readonly<Record<string, string>> = catalog

export function RotatableSticker({
  imagePath,
  name,
  artwork
}: {
  imagePath: string
  name: string
  artwork?: string
}) {
  const t = labels[useTranslation().language]
  const [yaw, setYaw] = useState(0)
  const [pitch, setPitch] = useState(0)
  const last = useRef<{ id: number; x: number; y: number } | null>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const [uploaded, setUploaded] = useState<{ path: string; profile?: string }>()
  const imported = finishes[imagePath.split('/')[3]]
  useEffect(() => {
    let active = true
    if (!imported && imagePath)
      void imageData(imagePath)
        .then((data) => {
          if (active) setUploaded({ path: imagePath, profile: data.pixels.finish })
        })
        .catch(() => {})
    return () => {
      active = false
    }
  }, [imagePath, imported])
  const profile = imported ?? (uploaded?.path === imagePath ? uploaded.profile : undefined) ?? ''
  const bands = useMemo(() => profile.split('|').map((p) => p.split(':')), [profile])
  const colors = useMemo(
    () =>
      profile
        ? bands.map(([style, , , ramp]) => chromeTexture(style + ':' + (ramp ?? '')).subarray(4096))
        : null,
    [profile, bands]
  )
  const turn = (dx: number, dy: number) => {
    setYaw((v) => Math.max(-80, Math.min(80, v + dx)))
    setPitch((v) => Math.max(-80, Math.min(80, v + dy)))
  }
  useLayoutEffect(() => {
    const ctx = overlay.current?.getContext('2d')
    if (!ctx || !colors) return
    const field = ctx.createImageData(12, 12)
    const angle = 1.6 * Math.sin((yaw * Math.PI) / 180) + 0.5 * Math.sin((pitch * Math.PI) / 180)
    for (let i = 0; i < 144; i++) {
      const band = Math.max(
        0,
        bands.findIndex((b) => b[1] && b[1][i] !== '0')
      )
      const [, mask, normals] = bands[band]
      const base = normals
        ? (32 + parseInt(normals[i * 2], 16) * 12) / 255
        : 0.28 + (0.32 * (i % 12)) / 12 + (0.18 * Math.floor(i / 12)) / 12
      const phase = base + angle
      const index = 3 * Math.floor(255 * (phase - Math.floor(phase)))
      field.data.set(colors[band].subarray(index, index + 3), i * 4)
      field.data[i * 4 + 3] = mask ? parseInt(mask[i], 16) * 17 : 255
    }
    ctx.putImageData(field, 0, 0)
  }, [colors, bands, yaw, pitch, artwork])
  return (
    <div
      className="sticker-inspect-stage"
      role="group"
      tabIndex={0}
      aria-label={t.rotate}
      title={t.rotate}
      onPointerDown={(e) => {
        if (e.button !== 0 || last.current) return
        e.currentTarget.setPointerCapture(e.pointerId)
        last.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
      }}
      onLostPointerCapture={() => {
        last.current = null
      }}
      onPointerMove={(e) => {
        const p = last.current
        if (p?.id !== e.pointerId) return
        turn((e.clientX - p.x) * 0.6, (p.y - e.clientY) * 0.6)
        p.x = e.clientX
        p.y = e.clientY
      }}
      onKeyDown={(e) => {
        const delta: Record<string, [number, number]> = {
          ArrowLeft: [-10, 0],
          ArrowRight: [10, 0],
          ArrowUp: [0, 10],
          ArrowDown: [0, -10]
        }
        if (delta[e.key]) {
          e.preventDefault()
          turn(...delta[e.key])
        }
      }}
    >
      {artwork ? (
        <div
          className="sticker-inspect-sheet"
          style={{ transform: 'rotateX(' + pitch + 'deg) rotateY(' + yaw + 'deg)' }}
        >
          <img src={artwork} alt={name} draggable={false} />
          {colors && (
            <canvas
              ref={overlay}
              width={12}
              height={12}
              aria-hidden="true"
              style={{ maskImage: 'url("' + artwork + '")' }}
            />
          )}
        </div>
      ) : (
        <Sticker aria-label={name} />
      )}
    </div>
  )
}
