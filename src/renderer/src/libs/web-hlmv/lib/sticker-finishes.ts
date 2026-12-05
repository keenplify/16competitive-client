import { stickerDepthLimit } from '../../../../../shared/sticker-rendering'
import { modelTextures, type StickerPixels } from '../../../../../shared/sticker-model'
import type { Projection, StickerAtlas, AtlasFace } from './sticker-atlas'
import catalog from './native-sticker-finishes.json'

type V = [number, number, number]
type Point = { u: number; v: number; depth: number; xyz: V }
type Placement = {
  sticker: StickerPixels
  projection: Projection
  imagePath?: string
  mirrorFinish?: boolean
}
type Layer = { name: string; vertices: V[]; normals: V[]; bones: number[]; commands: number[] }
const styles: Readonly<Record<string, string>> = catalog
const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
]
const unit = (a: V): V => {
  const n = Math.hypot(...a) || 1
  return [a[0] / n, a[1] / n, a[2] / n]
}
function clip(poly: Point[], axis: 'u' | 'v' | 'depth', edge: number, sign: number) {
  const out: Point[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length],
      ia = (a[axis] - edge) * sign >= 0,
      ib = (b[axis] - edge) * sign >= 0
    if (ia) out.push(a)
    if (ia !== ib) {
      const t = (edge - a[axis]) / (b[axis] - a[axis]),
        lerp = (x: number, y: number) => x + t * (y - x)
      out.push({
        u: lerp(a.u, b.u),
        v: lerp(a.v, b.v),
        depth: lerp(a.depth, b.depth),
        xyz: [lerp(a.xyz[0], b.xyz[0]), lerp(a.xyz[1], b.xyz[1]), lerp(a.xyz[2], b.xyz[2])]
      })
    }
  }
  return out
}
export function chromeTexture(key: string) {
  const [style, ramp] = key.split(':')
  const raw = new Uint8Array(64 * 64 + 768)
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) raw[y * 64 + x] = Math.round(255 * ((x * 0.73 + y * 0.27) / 63))
  for (let i = 0; i < 256; i++) {
    const t = i / 255,
      shine =
        0.035 +
        0.48 * Math.exp(-((t - 0.58) ** 2) / 0.012) +
        0.24 * Math.exp(-((t - 0.23) ** 2) / 0.003)
    const tint =
      style === 'h' || style === 'l'
        ? [0, 0.66, 0.33].map((k) => 0.12 + 0.88 * (0.5 + 0.5 * Math.cos((t + k) * Math.PI * 2)))
        : style === 'g'
          ? [1, 0.79, 0.39]
          : [1, 0.97, 0.91]
    tint.forEach((c, j) => {
      const offset = (Math.round(t * 15) * 3 + j) * 2
      const color = ramp ? parseInt(ramp.slice(offset, offset + 2), 16) / 255 : c
      raw[4096 + i * 3 + j] = Math.round(color * shine * 255)
    })
  }
  return raw
}
const GRID = 12
function emitFace(
  layer: Layer,
  face: AtlasFace,
  placement: Placement,
  profile: string,
  extent: number,
  view: DataView,
  limit: number,
  later: readonly Placement[]
) {
  const p = placement.projection,
    ids = face.vertexIds!,
    part = face.submodel!,
    width = extent * p.size,
    height = (width * placement.sticker.height) / placement.sticker.width
  const delta = face.points.map((q) => minus(q, p.center))
  const depth = width * stickerDepthLimit(
    dot(
      unit(cross(minus(face.points[1], face.points[0]), minus(face.points[2], face.points[0]))),
      p.normal
    )
  )
  if (
    !depth ||
    delta.every((d) => dot(d, p.normal) > depth) ||
    delta.every((d) => dot(d, p.normal) < -depth)
  )
    return
  const boneAt = view.getInt32(part + 84, true),
    vertAt = view.getInt32(part + 88, true),
    bone = view.getUint8(boneAt + ids[0])
  if (ids.some((i) => view.getUint8(boneAt + i) !== bone)) return
  const a = (p.angle * Math.PI) / 180,
    co = Math.cos(a),
    si = Math.sin(a)
  const points: Point[] = delta.map((d, i) => {
    const r = dot(d, p.right),
      u = dot(d, p.up),
      v = vertAt + ids[i] * 12
    return {
      depth: dot(d, p.normal),
      u: 0.5 + (r * co + u * si) / width,
      v: 0.5 - (-r * si + u * co) / height,
      xyz: [view.getFloat32(v, true), view.getFloat32(v + 4, true), view.getFloat32(v + 8, true)]
    }
  })
  const normal = unit(
    cross(minus(points[1].xyz, points[0].xyz), minus(points[2].xyz, points[0].xyz))
  )
  const surfacePoints = clip(clip(points, 'depth', -depth, 1), 'depth', depth, -1)
  if (surfacePoints.length < 3) return
  const bound = (key: 'u' | 'v', min: boolean) =>
    Math.max(
      0,
      Math.min(
        GRID,
        min
          ? Math.floor(Math.min(...points.map((q) => q[key])) * GRID)
          : Math.ceil(Math.max(...points.map((q) => q[key])) * GRID)
      )
    )
  const art = placement.sticker,
    [, mask, normals] = profile.split(':')
  const tx = unit(minus(points[1].xyz, points[0].xyz)),
    ty = unit(cross(normal, tx))
  for (let y = bound('v', true); y < bound('v', false); y++)
    for (let x = bound('u', true); x < bound('u', false); x++) {
      const col = placement.mirrorFinish ? GRID - 1 - x : x
      if (mask && parseInt(mask[y * GRID + col], 16) < 5) continue
      // Keep the entire reflective patch inside opaque printed artwork.
      if (
        [0.1, 0.5, 0.9].some((v) =>
          [0.1, 0.5, 0.9].some(
            (u) =>
              art.rgba[
                (Math.floor(((y + v) * art.height) / GRID) * art.width +
                  Math.floor(((x + u) * art.width) / GRID)) *
                  4 +
                  3
              ] < 192
          )
        )
      )
        continue
      const cell = clip(
        clip(clip(clip(surfacePoints, 'u', x / GRID, 1), 'u', (x + 1) / GRID, -1), 'v', y / GRID, 1),
        'v',
        (y + 1) / GRID,
        -1
      )
      if (cell.length < 3 || layer.vertices.length + cell.length > limit) continue
      const mid = cell.reduce(
        (v, q) => [v[0] + q.u / cell.length, v[1] + q.v / cell.length],
        [0, 0]
      )
      const localU = (mid[0] - 0.5) * width,
        localV = (0.5 - mid[1]) * height
      const along = localU * co - localV * si,
        above = localU * si + localV * co
      const center = p.center.map((v, i) => v + along * p.right[i] + above * p.up[i]) as V
      if (
        later.some((other) => {
          const q = other.projection,
            d = minus(center, q.center),
            w = extent * q.size,
            h = (w * other.sticker.height) / other.sticker.width
          if (dot(q.normal, p.normal) < 0.15 || Math.abs(dot(q.normal, d)) > w * 0.7) return false
          const a = (q.angle * Math.PI) / 180,
            r = dot(d, q.right),
            up = dot(d, q.up)
          const sx = Math.floor(
            (0.5 + (r * Math.cos(a) + up * Math.sin(a)) / w) * other.sticker.width
          )
          const sy = Math.floor(
            (0.5 - (-r * Math.sin(a) + up * Math.cos(a)) / h) * other.sticker.height
          )
          return (
            sx >= 0 &&
            sy >= 0 &&
            sx < other.sticker.width &&
            sy < other.sticker.height &&
            other.sticker.rgba[(sy * other.sticker.width + sx) * 4 + 3] >= 128
          )
        })
      )
        continue
      const first = layer.vertices.length
      const idx = (y * GRID + col) * 2
      const nx = normals ? (parseInt(normals[idx], 16) - 8) / 8 : 0,
        ny = normals ? (parseInt(normals[idx + 1], 16) - 8) / 8 : 0
      const surface = unit(normal.map((v, k) => v + tx[k] * nx + ty[k] * ny) as V)
      for (const q of cell) {
        layer.vertices.push(q.xyz.map((v, k) => v + normal[k] * 0.014) as V)
        layer.normals.push(surface)
        layer.bones.push(bone)
      }
      for (let j = 1; j + 1 < cell.length; j++)
        layer.commands.push(
          3,
          first,
          first,
          0,
          0,
          first + j,
          first + j,
          0,
          0,
          first + j + 1,
          first + j + 1,
          0,
          0
        )
    }
}
/** Append native additive chrome meshes. Preserve the contiguous texture tail required by retail GoldSrc. */
export function addNativeFinishes(
  model: Uint8Array,
  atlas: StickerAtlas,
  placements: readonly Placement[]
): Uint8Array {
  const active = placements
    .flatMap((p, index) =>
      (p.sticker.finish ?? styles[p.imagePath?.split('/')[3] ?? ''] ?? '')
        .split('|')
        .filter((profile) => profile && !/^.:0{144}:/.test(profile))
        .map((profile) => ({ p, index, profile }))
    )
    .filter((v) => v.profile)
  if (!active.length) return model
  const view = new DataView(model.buffer, model.byteOffset, model.byteLength),
    get = (o: number) => view.getInt32(o, true)
  const textures = modelTextures(model),
    boundary = get(188),
    prefix = model.slice(0, boundary),
    head = new DataView(prefix.buffer)
  const chunks: Uint8Array[] = [prefix]
  let end = prefix.length
  function append(data: Uint8Array) {
    const pad = (4 - (end % 4)) % 4
    if (pad) {
      chunks.push(new Uint8Array(pad))
      end += pad
    }
    const at = end
    chunks.push(data)
    end += data.length
    return at
  }
  const palette = new Map<string, number>(),
    groups = new Map<number, AtlasFace[]>()
  for (const f of atlas.faces)
    if (f.submodel !== undefined && f.vertexIds) {
      const list = groups.get(f.submodel)
      if (list) list.push(f)
      else groups.set(f.submodel, [f])
    }
  const matref = get(192)
  for (const [part, faces] of groups) {
    const meshCount = get(part + 72),
      vc = get(part + 80),
      nc = get(part + 92),
      meshAt = get(part + 76)
    let count = 0
    const layers: Layer[] = []
    for (const { p, index, profile } of active) {
      const budget = Math.min(2048 - vc, 2048 - nc) - count
      if (budget < 3 || meshCount + layers.length >= 256) break
      const [style, , , ramp] = profile.split(':')
      const key = style + ':' + (ramp ?? '')
      if (!palette.has(key) && textures.length + palette.size >= 128) continue
      const layer: Layer = { name: key, vertices: [], normals: [], bones: [], commands: [] }
      const later = placements.slice(index + 1)
      for (const f of faces)
        emitFace(
          layer,
          f,
          p,
          profile,
          atlas.extent,
          view,
          Math.min(
            budget,
            Math.max(24, Math.floor(Math.min(2048 - vc, 2048 - nc) / active.length))
          ),
          later
        )
      if (layer.commands.length) {
        layers.push(layer)
        count += layer.vertices.length
        if (!palette.has(layer.name)) palette.set(layer.name, palette.size)
      }
    }
    if (!layers.length) continue
    const meshes = new Uint8Array((meshCount + layers.length) * 20)
    meshes.set(model.subarray(meshAt, meshAt + meshCount * 20))
    const mv = new DataView(meshes.buffer)
    let off = 0
    layers.forEach((l, i) => {
      const commands = new Int16Array(l.commands.length + 1)
      for (let j = 0; j < l.commands.length; j += 13) {
        commands[j] = 3
        for (let k = 0; k < 3; k++) {
          commands[j + 1 + 4 * k] = vc + off + l.commands[j + 1 + 4 * k]
          commands[j + 2 + 4 * k] = nc + off + l.commands[j + 2 + 4 * k]
        }
      }
      const vals = [
        l.commands.length / 13,
        append(new Uint8Array(commands.buffer)),
        matref + palette.get(l.name)!,
        l.vertices.length,
        nc + off
      ]
      vals.forEach((v, k) => mv.setInt32((meshCount + i) * 20 + k * 4, v, true))
      off += l.vertices.length
    })
    head.setInt32(part + 72, meshCount + layers.length, true)
    head.setInt32(part + 76, append(meshes), true)
    for (const [slot, original, key] of [
      [80, vc, 'vertices'],
      [92, nc, 'normals']
    ] as const) {
      const a = new Uint8Array(original + count),
        b = new Uint8Array((original + count) * 12)
      a.set(model.subarray(get(part + slot + 4), get(part + slot + 4) + original))
      b.set(model.subarray(get(part + slot + 8), get(part + slot + 8) + original * 12))
      let start = original
      for (const l of layers) {
        a.set(l.bones, start)
        new Float32Array(b.buffer).set(l[key].flat(), start * 3)
        start += l.bones.length
      }
      head.setInt32(part + slot, original + count, true)
      head.setInt32(part + slot + 4, append(a), true)
      head.setInt32(part + slot + 8, append(b), true)
    }
  }
  if (!palette.size) return model
  const skin = new Uint8Array((matref + palette.size) * get(196) * 2),
    sv = new DataView(skin.buffer)
  for (let f = 0; f < get(196); f++) {
    const from = get(200) + f * matref * 2,
      at = f * (matref + palette.size) * 2
    skin.set(model.subarray(from, from + matref * 2), at)
    for (const i of palette.values()) sv.setInt16(at + (matref + i) * 2, textures.length + i, true)
  }
  head.setInt32(192, matref + palette.size, true)
  head.setInt32(200, append(skin), true)
  const desc = new Uint8Array((textures.length + palette.size) * 80),
    dv = new DataView(desc.buffer)
  desc.set(model.subarray(get(184), get(184) + textures.length * 80))
  head.setInt32(180, textures.length + palette.size, true)
  head.setInt32(184, append(desc), true)
  head.setInt32(188, end, true)
  for (let i = 0; i < textures.length; i++) {
    const t = textures[i],
      pixels = model.subarray(t.offset, t.offset + t.width * t.height + 768)
    dv.setInt32(i * 80 + 76, end, true)
    chunks.push(pixels)
    end += pixels.length
  }
  for (const [name, i] of palette) {
    const at = (textures.length + i) * 80
    desc.set(new TextEncoder().encode('finish_' + name[0] + i + '.bmp'), at)
    ;[38, 64, 64, end].forEach((n, k) => dv.setInt32(at + 64 + k * 4, n, true))
    const raw = chromeTexture(name)
    chunks.push(raw)
    end += raw.length
  }
  if (end > 16 * 1024 * 1024) return model
  head.setInt32(72, end, true)
  const out = new Uint8Array(end)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}
