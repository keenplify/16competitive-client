import {
  STICKER_BEVEL_MIN_FACING,
  STICKER_BEVEL_DEPTH,
  STICKER_FRONT_FACING,
  STICKER_PROJECTION_DEPTH
} from '../../../../shared/sticker-rendering'
import THREE from '../../libs/web-hlmv/lib/three'
import { chromeTexture } from '../../libs/web-hlmv/lib/sticker-finishes'
import profiles from '../../libs/web-hlmv/lib/native-sticker-finishes.json'
import type { Projection, StickerAtlas } from '../../libs/web-hlmv/lib/sticker-atlas'
import type { StickerPixels } from '../../../../shared/sticker-model'

type Placement = { imagePath?: string; sticker: StickerPixels; projection: Projection }
const catalog: Readonly<Record<string, string>> = profiles
const slots = 5
const vertexShader = `
uniform vec3 center;
uniform vec3 horizontal;
uniform vec3 vertical;
uniform vec3 surfaceNormal;
uniform float width;
varying vec2 stickerUv;
varying float depth;
varying float facing;
varying vec3 viewAxis;
void main() {
  vec3 offset = position - center;
  stickerUv = vec2(0.5 + dot(offset, horizontal), 0.5 - dot(offset, vertical));
  depth = dot(offset, surfaceNormal) / width;
  facing = dot(normal, surfaceNormal);
  viewAxis = vec3(modelViewMatrix[0].z, modelViewMatrix[1].z, modelViewMatrix[2].z);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`
const fragmentShader = `
uniform sampler2D artwork;
uniform sampler2D surface;
uniform sampler2D palette;
uniform vec3 sweep;
varying vec2 stickerUv;
varying float depth;
varying float facing;
varying vec3 viewAxis;
void main() {
  float reach = facing < ${STICKER_FRONT_FACING} ? ${STICKER_BEVEL_DEPTH} : ${STICKER_PROJECTION_DEPTH};
  if (facing < ${STICKER_BEVEL_MIN_FACING} || abs(depth) > reach || any(lessThan(stickerUv, vec2(0.0))) ||
      any(greaterThanEqual(stickerUv, vec2(1.0)))) discard;
  vec4 color = texture2D(artwork, stickerUv);
  if (color.a == 0.0) discard;
  vec4 mask = texture2D(surface, stickerUv);
  float phase = mask.b + dot(normalize(viewAxis), sweep);
  vec3 sheen = texture2D(palette, vec2(fract(phase), (floor(mask.r * 20.0) + 0.5) / 20.0)).rgb;
  gl_FragColor = vec4(color.rgb + sheen * mask.g, color.a);
}`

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

// Use the same eligible faces and projection coordinates as the MDL baker. The GPU
// samples the original sticker image directly, even on models with tiny UV islands.
function projectionGeometry(atlas: StickerAtlas) {
  const positions: number[] = []
  for (const face of atlas.faces) {
    for (const point of face.points) positions.push(...point)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.addAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

function pixelTexture(pixels: StickerPixels) {
  const texture = new THREE.DataTexture(pixels.rgba, pixels.width, pixels.height, THREE.RGBAFormat)
  texture.needsUpdate = true
  return texture
}

function stickerLayer(geometry: THREE.BufferGeometry, placement: Placement, slot: number) {
  const { sticker } = placement
  const profile = sticker.finish ?? catalog[placement.imagePath?.split('/')[3] ?? ''] ?? ''
  const artwork = pixelTexture(sticker)
  artwork.magFilter = artwork.minFilter = THREE.LinearFilter
  const surface = pixelTexture(finishPixels(sticker, profile, slot))
  const colors = new Uint8Array(256 * slots * 4 * 4)
  if (profile)
    profile.split('|').forEach((band, index) => {
      const [style, , , ramp] = band.split(':')
      const rgb = chromeTexture(style + ':' + (ramp ?? '')).subarray(4096)
      for (let i = 0; i < 256; i++) {
        const offset = ((slot * 4 + index) * 256 + i) * 4
        colors.set(rgb.subarray(i * 3, i * 3 + 3), offset)
        colors[offset + 3] = 255
      }
    })
  const palette = pixelTexture({ width: 256, height: slots * 4, rgba: colors })
  const uniforms = {
    artwork: { value: artwork },
    surface: { value: surface },
    palette: { value: palette },
    center: { value: new THREE.Vector3() },
    horizontal: { value: new THREE.Vector3() },
    vertical: { value: new THREE.Vector3() },
    surfaceNormal: { value: new THREE.Vector3() },
    sweep: { value: new THREE.Vector3() },
    width: { value: 1 }
  }
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.renderOrder = slot + 1
  return {
    mesh,
    sticker,
    imagePath: placement.imagePath,
    update(p: Projection, extent: number) {
      const angle = (p.angle * Math.PI) / 180
      const width = p.size * extent
      const height = (width * sticker.height) / sticker.width
      const right = new THREE.Vector3().fromArray(p.right)
      const up = new THREE.Vector3().fromArray(p.up)
      uniforms.width.value = width
      uniforms.center.value.fromArray(p.center)
      uniforms.surfaceNormal.value.fromArray(p.normal)
      uniforms.horizontal.value
        .copy(right)
        .multiplyScalar(Math.cos(angle) / width)
        .addScaledVector(up, Math.sin(angle) / width)
      uniforms.vertical.value
        .copy(up)
        .multiplyScalar(Math.cos(angle) / height)
        .addScaledVector(right, -Math.sin(angle) / height)
      uniforms.sweep.value
        .copy(right)
        .multiplyScalar(Math.cos(angle) * 1.6)
        .addScaledVector(up, Math.sin(angle) * 1.6 + 0.5)
    },
    dispose() {
      mesh.parent?.remove(mesh)
      for (const texture of [artwork, surface, palette]) texture.dispose()
      material.dispose()
    }
  }
}

export class PlacementFinishPreview {
  private geometry?: THREE.BufferGeometry
  private readonly layers: ReturnType<typeof stickerLayer>[] = []

  constructor(private readonly container: THREE.Group) {}

  update(atlas: StickerAtlas, placements: Placement[]) {
    this.geometry ??= projectionGeometry(atlas)
    while (this.layers.length > placements.length) this.layers.pop()!.dispose()
    placements.forEach((placement, slot) => {
      let layer = this.layers[slot]
      if (
        !layer ||
        layer.sticker !== placement.sticker ||
        layer.imagePath !== placement.imagePath
      ) {
        layer?.dispose()
        layer = stickerLayer(this.geometry!, placement, slot)
        this.layers[slot] = layer
        this.container.add(layer.mesh)
      }
      layer.update(placement.projection, atlas.extent)
    })
  }

  dispose() {
    for (const layer of this.layers) layer.dispose()
    this.geometry?.dispose()
  }
}
