import { useEffect, useRef } from 'react'
import THREE from '../../libs/web-hlmv/lib/three'
import { CaseIcon } from './CaseIcon'
import type { InventoryCase } from '../../../../shared/cases'
import { ensureStickerArtwork, useInventoryStore } from '../inventory/inventory.store'
import blankBox from './media/sticker-case-base.png'
import blankKey from './media/sticker-key-base.png'
import defaultBox from './media/case-preview.png'
import defaultKey from './media/case-key.png'

type Pose = 'closed' | 'unlock' | 'open'
type Point = [number, number, number]
type Pixel = [number, number]
const smooth = (t: number) => {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

// The admin generator projects the same front, side and lid onto each 403×302 atlas.
function buildCase(map: THREE.Texture) {
  const root = new THREE.Group()
  const hinge = new THREE.Group()
  hinge.position.set(0, 1.36, -0.78)
  root.add(hinge)
  const shell = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })
  const lining = new THREE.MeshPhongMaterial({ color: 0x302922, side: THREE.DoubleSide })
  const pieces: THREE.BufferGeometry[] = []
  function panel(parent: THREE.Group, corners: Point[], pixels?: Pixel[]) {
    const geometry = new THREE.BufferGeometry()
    geometry.addAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3))
    geometry.setIndex([0, 1, 2, 0, 2, 3])
    if (pixels)
      geometry.addAttribute(
        'uv',
        new THREE.Float32BufferAttribute(
          pixels.flatMap(([x, y]) => [x / 403, 1 - y / 302]),
          2
        )
      )
    geometry.computeVertexNormals()
    pieces.push(geometry)
    parent.add(new THREE.Mesh(geometry, pixels ? shell : lining))
  }
  function section(
    parent: THREE.Group,
    bottom: number,
    height: number,
    depthOffset: number,
    lower: Pixel[],
    upper: Pixel[],
    cap: boolean
  ) {
    const ring = (y: number): Point[] => [
      [-1.5, y, depthOffset + 0.78],
      [1.5, y, depthOffset + 0.78],
      [1.5, y, depthOffset - 0.78],
      [-1.5, y, depthOffset - 0.78]
    ]
    const low = ring(bottom),
      high = ring(bottom + height)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      panel(
        parent,
        [low[i], low[j], high[j], high[i]],
        i < 2 ? [lower[i], lower[j], upper[j], upper[i]] : undefined
      )
    }
    if (cap) panel(parent, high, upper)
    else {
      const inner: Point[] = high.map(([x, y, z]) => [x * 0.94, y, z * 0.9])
      const floor: Point[] = inner.map(([x, y, z]) => [x, y - 0.38, z])
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4
        panel(parent, [high[i], high[j], inner[j], inner[i]])
        panel(parent, [inner[i], inner[j], floor[j], floor[i]])
      }
      panel(parent, floor)
    }
    panel(parent, low)
  }
  const seam: Pixel[] = [
    [31, 108],
    [291, 149],
    [371, 99],
    [114, 54]
  ]
  section(
    root,
    0,
    1.36,
    0,
    [
      [35, 233],
      [290, 274],
      [366, 224],
      [114, 181]
    ],
    seam,
    false
  )
  section(
    hinge,
    0,
    0.24,
    0.78,
    seam,
    [
      [41, 78],
      [286, 121],
      [360, 67],
      [116, 26]
    ],
    true
  )
  return {
    root,
    hinge,
    dispose() {
      pieces.forEach((g) => g.dispose())
      shell.dispose()
      lining.dispose()
    }
  }
}

export function CaseScene({
  item,
  pose,
  reduced,
  glowColor
}: {
  item: InventoryCase
  pose: Pose
  reduced: boolean
  glowColor?: string
}) {
  const coverPath = (!item.caseIcon || !item.keyIcon) && item.stickerCover
  const cover = useInventoryStore((state) => (coverPath ? state.images[coverPath] : undefined))
  useEffect(() => {
    if (coverPath) void ensureStickerArtwork(coverPath).catch(() => undefined)
  }, [coverPath])
  const host = useRef<HTMLDivElement>(null)
  const update = useRef<(pose: Pose) => void>(undefined)
  useEffect(() => {
    const node = host.current!
    if (coverPath && !cover && !item.caseIcon) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true })
    } catch {
      return
    }
    const canvas = renderer.domElement
    node.appendChild(canvas)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60)
    scene.add(new THREE.HemisphereLight(0xfff1d7, 0x625349, 1.2))
    let alive = true,
      ready = false,
      keyReady = false,
      frame = 0,
      start = 0
    let current: Pose = 'closed'
    const loader = new THREE.TextureLoader()
    function artwork(kind: 'CASE' | 'KEY', onReady: () => void) {
      const isBox = kind === 'CASE'
      const icon = isBox ? item.caseIcon : item.keyIcon
      if (icon || !cover) return loader.load(icon || (isBox ? defaultBox : defaultKey), onReady)
      const texture = new THREE.Texture()
      const image = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          new THREE.ImageLoader().load(src, resolve, undefined, reject)
        })
      void Promise.all([image(isBox ? blankBox : blankKey), image(cover)])
        .then(([base, emblem]) => {
          if (!alive) return
          const layer = document.createElement('canvas')
          layer.width = base.width
          layer.height = base.height
          const ctx = layer.getContext('2d')
          if (!ctx) return
          ctx.drawImage(base, 0, 0)
          if (isBox) ctx.transform(1, 0.16, 0, 0.94, 112, 143)
          else ctx.translate(146, 59)
          const size = isBox ? 90 : 62
          const scale = size / Math.max(emblem.width, emblem.height)
          const width = emblem.width * scale,
            height = emblem.height * scale
          ctx.drawImage(emblem, (size - width) / 2, (size - height) / 2, width, height)
          texture.image = layer
          texture.needsUpdate = true
          onReady()
        })
        .catch(() => undefined)
      return texture
    }
    const boxTexture = artwork('CASE', () => {
      ready = true
      draw()
    })
    const keyTexture = artwork('KEY', () => {
      keyReady = true
      draw()
    })
    for (const texture of [boxTexture, keyTexture]) {
      texture.minFilter = THREE.LinearFilter
      texture.generateMipmaps = false
    }
    const box = buildCase(boxTexture)
    scene.add(box.root)
    // The tray and case walls write depth before the luminous surface is drawn.
    const glowMaterial = new THREE.ShaderMaterial({
      uniforms: { tint: { value: new THREE.Color(glowColor || '#ffffff') }, lift: { value: 0 } },
      vertexShader:
        'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader:
        'uniform vec3 tint; uniform float lift; varying vec2 vUv; void main(){ float r=length((vUv-.5)*2.0); float a=1.0-smoothstep(.05,1.0,r); gl_FragColor=vec4(tint,a*lift*.85); }',
      transparent: true,
      depthWrite: false
    })
    const glowGeometry = new THREE.PlaneGeometry(2.78, 1.36)
    const glow = new THREE.Mesh(glowGeometry, glowMaterial)
    glow.rotation.x = -Math.PI / 2
    glow.position.y = 0.99
    box.root.add(glow)
    const light = new THREE.PointLight(glowColor || '#ffffff', 0, 2.4)
    light.position.set(0, 1.18, 0)
    box.root.add(light)
    const keyMaterial = new THREE.MeshBasicMaterial({
      map: keyTexture,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false
    })
    const keyGeometry = new THREE.PlaneGeometry(1.24, 1.075)
    const key = new THREE.Mesh(keyGeometry, keyMaterial)
    scene.add(key)
    function draw() {
      if (!alive || !ready || !node.clientWidth || !node.clientHeight) return
      const t =
        current === 'unlock' ? (performance.now() - start) / 1000 : current === 'open' ? 3 : 0
      const lift = smooth((t - 1.05) / 1.15)
      glowMaterial.uniforms.lift.value = lift
      light.intensity = lift * 1.8
      box.hinge.rotation.x = -1.48 * lift
      key.visible = keyReady && current === 'unlock' && t < 1.55 && !reduced
      const approach = smooth(t / 0.72)
      key.position.set(1.86 - 0.65 * approach, 1.82 - 0.53 * approach, 1.95 - 0.96 * approach)
      key.rotation.set(0, 0.15, -0.34 + 0.96 * smooth((t - 0.64) / 0.48))
      keyMaterial.opacity = 1 - smooth((t - 1.12) / 0.43)
      camera.aspect = node.clientWidth / node.clientHeight
      const distance = Math.max(1, 1.35 / camera.aspect)
      camera.position.set(3.1 * distance, 3.6 * distance, 6.8 * distance)
      camera.lookAt(new THREE.Vector3(0, 1, 0))
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
      canvas.style.visibility = 'visible'
      node.dataset.rendered = 'true'
      if (current === 'unlock' && t < 2.25 && !frame)
        frame = requestAnimationFrame(() => {
          frame = 0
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
    update.current = (next) => {
      current = next
      start = performance.now()
      draw()
    }
    return () => {
      alive = false
      update.current = undefined
      observer.disconnect()
      cancelAnimationFrame(frame)
      canvas.removeEventListener('webglcontextlost', lost)
      delete node.dataset.rendered
      canvas.remove()
      glowMaterial.dispose()
      glowGeometry.dispose()
      box.dispose()
      keyGeometry.dispose()
      keyMaterial.dispose()
      boxTexture.dispose()
      keyTexture.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    }
  }, [item.caseIcon, item.keyIcon, coverPath, cover, reduced, glowColor])
  useEffect(() => {
    update.current?.(reduced && pose === 'unlock' ? 'open' : pose)
  }, [pose, reduced, item, cover, glowColor])
  return (
    <div className="case-world" ref={host} role="img" aria-label={item.name}>
      <CaseIcon kind="CASE" item={item} />
    </div>
  )
}
