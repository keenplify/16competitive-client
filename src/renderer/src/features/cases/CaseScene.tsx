import { useEffect, useRef } from 'react'
import THREE from '../../libs/web-hlmv/lib/three'
import { CaseIcon } from './CaseIcon'
import { dustOpening } from './dust-opening'
import type { InventoryCase } from '../../../../shared/cases'
import { ensureStickerArtwork, useInventoryStore } from '../inventory/inventory.store'
import blankKey from './media/sticker-key-base.png'
import stockLogo from './media/dust/Front-Logo.png'

type Pose = 'closed' | 'unlock' | 'open'
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) =>
    new THREE.ImageLoader().load(url, resolve, undefined, reject)
  )
}
// The admin PNG generator centers its emblem in this region of the matching key.
// Comparing against the blank template preserves the shape of transparent stickers.
async function keyEmblem(url: string) {
  const [key, base] = await Promise.all([loadImage(url), loadImage(blankKey)])
  if (key.width !== base.width || key.height !== base.height) throw Error('CUSTOM_KEY_LAYOUT')
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 62
  const ctx = canvas.getContext('2d')!
  function sample(image: HTMLImageElement) {
    ctx.clearRect(0, 0, 62, 62)
    ctx.drawImage(image, 146, 59, 62, 62, 0, 0, 62, 62)
    return ctx.getImageData(0, 0, 62, 62)
  }
  const result = sample(key),
    original = sample(base)
  let visible = 0
  for (let i = 0; i < result.data.length; i += 4) {
    const difference = Math.max(
      ...[0, 1, 2].map((channel) => Math.abs(result.data[i + channel] - original.data[i + channel]))
    )
    result.data[i + 3] = Math.min(255, difference * 30)
    if (difference > 2) visible++
  }
  if (!visible) throw Error('NO_KEY_EMBLEM')
  ctx.putImageData(result, 0, 0)
  return canvas
}
type SceneProps = { item: InventoryCase; pose: Pose; reduced: boolean; glowColor?: string }

export function CaseScene(props: SceneProps) {
  if (props.item.capsule) {
    return (
      <div className="case-world" role="img" aria-label={props.item.name}>
        <CaseIcon kind="CASE" item={props.item} />
      </div>
    )
  }
  return <CrateScene {...props} />
}

function CrateScene({ item, pose, reduced, glowColor }: SceneProps) {
  const host = useRef<HTMLDivElement>(null)
  const update = useRef<((pose: Pose, color?: string) => void) | undefined>(undefined)
  useEffect(() => {
    const node = host.current!
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
    } catch {
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    const canvas = renderer.domElement
    node.appendChild(canvas)
    let alive = true,
      raf = 0,
      start = 0,
      current: Pose = 'closed',
      color: string | undefined
    const custom = !!(item.caseIcon || item.stickerCover || item.keyIcon)
    let ready = !custom
    const world = dustOpening(draw, custom)
    async function setEmblem() {
      let image: HTMLImageElement | HTMLCanvasElement | undefined
      if (item.emblemIcon) image = await loadImage(item.emblemIcon).catch(() => undefined)
      if (!image && item.stickerCover) {
        await ensureStickerArtwork(item.stickerCover).catch(() => undefined)
        const url = useInventoryStore.getState().images[item.stickerCover]
        if (url) image = await loadImage(url)
      }
      if (!image && item.keyIcon) image = await keyEmblem(item.keyIcon).catch(() => undefined)
      if (!image && item.caseIcon) image = await loadImage(item.caseIcon)
      if (!image) image = await loadImage(stockLogo)
      if (alive) {
        ready = true
        world.emblem(image)
      }
    }
    void setEmblem().catch(() => undefined)
    function draw() {
      if (!alive || !ready || !node.clientWidth || !node.clientHeight) return
      const frame =
        current === 'open'
          ? 95
          : current === 'unlock'
            ? Math.min(95, (performance.now() - start) * 0.024)
            : 0
      world.frame(frame, node.clientWidth / node.clientHeight, current === 'closed', color)
      renderer.render(world.scene, world.camera)
      node.dataset.rendered = 'true'
      canvas.style.visibility = 'visible'
      if (current === 'unlock' && frame < 95 && !raf)
        raf = requestAnimationFrame(() => {
          raf = 0
          draw()
        })
    }
    function resize() {
      renderer.setSize(Math.max(1, node.clientWidth), Math.max(1, node.clientHeight), false)
      draw()
    }
    function lost(e: Event) {
      e.preventDefault()
      ready = false
      delete node.dataset.rendered
      canvas.style.visibility = 'hidden'
    }
    canvas.addEventListener('webglcontextlost', lost)
    const observer = new ResizeObserver(resize)
    observer.observe(node)
    resize()
    update.current = (next, tint) => {
      if (current !== next) start = performance.now()
      current = next
      color = tint
      draw()
    }
    return () => {
      alive = false
      update.current = undefined
      observer.disconnect()
      cancelAnimationFrame(raf)
      canvas.removeEventListener('webglcontextlost', lost)
      delete node.dataset.rendered
      canvas.remove()
      world.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    }
  }, [item.caseIcon, item.keyIcon, item.stickerCover, item.emblemIcon])
  useEffect(
    () => update.current?.(reduced && pose === 'unlock' ? 'open' : pose, glowColor),
    [item, pose, reduced, glowColor]
  )
  return (
    <div className="case-world" ref={host} role="img" aria-label={item.name}>
      <CaseIcon kind="CASE" item={item} />
    </div>
  )
}
