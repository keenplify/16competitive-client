import THREE from '../../libs/web-hlmv/lib/three'
import { chromeTexture } from '../../libs/web-hlmv/lib/sticker-finishes'
import profiles from '../../libs/web-hlmv/lib/native-sticker-finishes.json'
import {
  projectedStickerLayers,
  type Projection,
  type StickerAtlas
} from '../../libs/web-hlmv/lib/sticker-atlas'
import type { StickerPixels } from '../../../../shared/sticker-model'

type Placement = { imagePath?: string; sticker: StickerPixels; projection: Projection }
const catalog: Readonly<Record<string, string>> = profiles
const slots = 5
const vertexShader = `
varying vec2 atlasUv;
varying vec3 viewAxis;
void main() {
  atlasUv = uv;
  viewAxis = vec3(modelViewMatrix[0].z, modelViewMatrix[1].z, modelViewMatrix[2].z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const fragmentShader = `
uniform sampler2D surface;
uniform sampler2D palette;
uniform vec3 sweep[5];
varying vec2 atlasUv;
varying vec3 viewAxis;
void main() {
  vec4 sampleData = texture2D(surface, atlasUv);
  float strength = sampleData.g * sampleData.a;
  if (strength < 0.01) discard;
  float row = floor(sampleData.r * 20.0);
  float phase = sampleData.b;
  for (int i = 0; i < 5; i++) {
    if (abs(floor(row / 4.0) - float(i)) < 0.5) phase += dot(normalize(viewAxis), sweep[i]);
  }
  vec3 color = texture2D(palette, vec2(fract(phase), (row + 0.5) / 20.0)).rgb;
  gl_FragColor = vec4(color, strength);
}`

// Keep opacity even for paper stickers so later placements cover earlier highlights.
function finishPixels(sticker: StickerPixels, profile: string, slot: number): StickerPixels {
  const bands = profile.split('|').map((p) => p.split(':'))
  const { width, height } = sticker
  const rgba = new Uint8Array(sticker.rgba.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const cell = Math.floor((y * 12) / height) * 12 + Math.floor((x * 12) / width)
      const band = Math.max(
        0,
        bands.findIndex((fields) => fields[1] && fields[1][cell] !== '0')
      )
      const [, mask, normals] = bands[band]
      rgba[i] = Math.round((255 * (slot * 4 + band + 0.5)) / (slots * 4))
      rgba[i + 1] = profile ? (mask ? parseInt(mask[cell], 16) * 17 : 255) : 0
      rgba[i + 2] = normals
        ? parseInt(normals[cell * 2], 16) * 12 + 32
        : Math.round(255 * (0.28 + (0.32 * x) / width + (0.18 * y) / height))
      rgba[i + 3] = sticker.rgba[i + 3]
    }
  }
  return { width, height, rgba }
}

export class PlacementFinishPreview {
  private readonly pages = new Map<
    number,
    { texture: THREE.DataTexture; material: THREE.ShaderMaterial; meshes: THREE.Mesh[] }
  >()
  private readonly palette = new THREE.DataTexture(
    new Uint8Array(256 * slots * 16),
    256,
    slots * 4,
    THREE.RGBAFormat
  )
  private readonly sweep = Array.from({ length: slots }, () => new THREE.Vector3())
  private readonly masks = new WeakMap<StickerPixels, { key: string; pixels: StickerPixels }>()
  private paletteKey = ''

  constructor(private readonly weapon: THREE.Mesh[]) {}

  update(atlas: StickerAtlas, placements: Placement[]) {
    for (const page of this.pages.values()) for (const mesh of page.meshes) mesh.visible = false
    const finishes = placements.map(
      (p) => p.sticker.finish ?? catalog[p.imagePath?.split('/')[3] ?? ''] ?? ''
    )
    if (!finishes.some(Boolean)) return
    const paletteKey = finishes.join('|')
    if (paletteKey !== this.paletteKey) {
      finishes.forEach((profile, slot) => {
        if (!profile) return
        profile.split('|').forEach((band, index) => {
          const [style, , , ramp] = band.split(':')
          const colors = chromeTexture(style + ':' + (ramp ?? '')).subarray(4096)
          for (let i = 0; i < 256; i++) {
            const at = ((slot * 4 + index) * 256 + i) * 4
            this.palette.image.data.set(colors.subarray(i * 3, i * 3 + 3), at)
            this.palette.image.data[at + 3] = 255
          }
        })
      })
      this.palette.needsUpdate = true
      this.paletteKey = paletteKey
    }
    const masks = placements.map(({ sticker, projection }, slot) => {
      const angle = (projection.angle * Math.PI) / 180
      this.sweep[slot]
        .fromArray(projection.right)
        .multiplyScalar(Math.cos(angle) * 1.6)
        .addScaledVector(new THREE.Vector3().fromArray(projection.up), Math.sin(angle) * 1.6 + 0.5)
      const key = finishes[slot] + slot
      let mask = this.masks.get(sticker)
      if (mask?.key !== key) {
        mask = { key, pixels: finishPixels(sticker, finishes[slot], slot) }
        this.masks.set(sticker, mask)
      }
      return { sticker: mask.pixels, projection }
    })
    for (const [index, rgba] of projectedStickerLayers(atlas, masks)) {
      let page = this.pages.get(index)
      if (!page) {
        const side = Math.sqrt(rgba.length / 4)
        const texture = new THREE.DataTexture(
          new Uint8Array(rgba.length),
          side,
          side,
          THREE.RGBAFormat
        )
        const material = new THREE.ShaderMaterial({
          vertexShader,
          fragmentShader,
          uniforms: {
            surface: { value: texture },
            palette: { value: this.palette },
            sweep: { value: this.sweep }
          },
          side: THREE.DoubleSide,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1
        })
        const meshes = this.weapon
          .filter((m) => m.userData.texture === index)
          .map((parent) => {
            const mesh = new THREE.Mesh(parent.geometry, material)
            mesh.renderOrder = 1
            parent.add(mesh)
            return mesh
          })
        page = { texture, material, meshes }
        this.pages.set(index, page)
      }
      const { data, width, height } = page.texture.image
      const stride = width * 4
      for (let y = 0; y < height; y++)
        data.set(rgba.subarray(y * stride, (y + 1) * stride), (height - y - 1) * stride)
      page.texture.needsUpdate = true
      for (const mesh of page.meshes) mesh.visible = true
    }
  }

  dispose() {
    for (const page of this.pages.values()) {
      for (const mesh of page.meshes) mesh.parent?.remove(mesh)
      page.texture.dispose()
      page.material.dispose()
    }
    this.palette.dispose()
  }
}
