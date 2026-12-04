import THREE from '../../libs/web-hlmv/lib/three'
import raw from './media/dust/opening.json?raw'
import crate from './media/dust/box.png'
import door from './media/dust/door.png'
import sand from './media/dust/sand.png'
import wall from './media/dust/wall.png'
import logo from './media/dust/Front-Logo.png'

type Part = {
  name: string
  surfaces: Record<string, { pos: number[]; uv: number[] }>
  poses: number[][]
}
// Sampled world-space transforms from the original 24 fps Blender camera and object tracks.
const data: {
  parts: Part[]
  camera: number[][]
  colors: Record<string, [number, number, number]>
} = JSON.parse(raw)
export const openingDuration = (data.camera.length / 24) * 1000
const textures: Record<string, string> = { box: crate, door, sand, wall }
export function dustOpening(redraw: () => void, custom: boolean) {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x96856d)
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.015, 100)
  const hemi = new THREE.HemisphereLight(0xfff3df, 0xb9ab99, 0.8)
  hemi.position.set(0, 0, 1)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xffe4bb, 0.58)
  sun.position.set(-3, -5, 7)
  scene.add(sun)
  const loader = new THREE.TextureLoader()
  const ownedTextures: THREE.Texture[] = []
  function texture(url: string, tile = false) {
    const tex = loader.load(url, redraw)
    if (tile) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.magFilter = THREE.NearestFilter
    }
    ownedTextures.push(tex)
    return tex
  }
  const materials: Record<string, THREE.MeshPhongMaterial> = {}
  const geometries: THREE.BufferGeometry[] = []
  function material(name: string) {
    if (materials[name]) return materials[name]
    const paint = new THREE.Color(...data.colors[name])
    paint.convertLinearToGamma()
    const mat = new THREE.MeshPhongMaterial({
      color: paint,
      side: THREE.DoubleSide,
      shininess: 14,
      specular: 0x151515
    })
    if (textures[name]) {
      mat.map = texture(textures[name], true)
      mat.color.setHex(name === 'box' ? 0xb9b0a4 : 0xe4ddcf)
      mat.specular.setHex(0)
    }
    if (name === 'Front Logo') {
      mat.color.setHex(0xffffff)
      mat.transparent = true
      mat.depthWrite = false
      mat.map = custom ? null : texture(logo)
      mat.visible = !custom
    }
    return (materials[name] = mat)
  }
  const parts = data.parts.map((part) => {
    const group = new THREE.Group()
    for (const [name, surface] of Object.entries(part.surfaces)) {
      const geo = new THREE.BufferGeometry()
      geo.addAttribute('position', new THREE.Float32BufferAttribute(surface.pos, 3))
      geo.addAttribute('uv', new THREE.Float32BufferAttribute(surface.uv, 2))
      geo.computeVertexNormals()
      geometries.push(geo)
      group.add(new THREE.Mesh(geo, material(name)))
    }
    scene.add(group)
    return { group, part }
  })
  const keyBadge = materials['Amber enamel']
  const inside = new THREE.PointLight(0xffffff, 0, 3.1)
  inside.position.set(0, -0.05, 1.25)
  scene.add(inside)
  // Keep the luminous surface below the lip so the front shell occludes it.
  const trayGeo = new THREE.PlaneGeometry(2.85, 1.7)
  const trayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { tint: { value: new THREE.Color() }, strength: { value: 0 } },
    vertexShader:
      'varying vec2 uv0;void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:
      'varying vec2 uv0;uniform vec3 tint;uniform float strength;void main(){float r=length((uv0-.5)*2.);gl_FragColor=vec4(tint,(1.-smoothstep(.05,1.,r))*strength);}'
  })
  const tray = new THREE.Mesh(trayGeo, trayMat)
  tray.position.set(0, -0.1, 1.3)
  scene.add(tray)
  // Sample a soft column in world space. The case and lid occlude each slice.
  const positions: number[] = [],
    indices: number[] = []
  const layers = 48
  for (let i = 0; i < layers; i++) {
    const h = (i + 0.5) / layers,
      v = i * 4
    positions.push(-1, -1, h, 1, -1, h, 1, 1, h, -1, 1, h)
    indices.push(v, v + 1, v + 2, v, v + 2, v + 3)
  }
  const shaftGeo = new THREE.BufferGeometry()
  shaftGeo.addAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  shaftGeo.setIndex(indices)
  const shaftMat = new THREE.ShaderMaterial({
    uniforms: trayMat.uniforms,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `uniform float strength; varying vec3 samplePos;
      void main(){samplePos=position;float h=position.z;
        vec3 point=vec3(position.xy*vec2(1.29,.69)*(1.+h*.13), h*2.25*strength);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);}`,
    fragmentShader: `uniform vec3 tint; uniform float strength; varying vec3 samplePos;
      void main(){float r=length(samplePos.xy);
        float edge=1.-smoothstep(.18,1.,r);
        float fade=pow(1.-samplePos.z,1.45);
        gl_FragColor=vec4(tint,edge*fade*.105*strength);}`
  })
  const shaft = new THREE.Mesh(shaftGeo, shaftMat)
  shaft.position.copy(tray.position)
  shaft.frustumCulled = false
  scene.add(shaft)
  const q = new THREE.Quaternion(),
    target = new THREE.Quaternion()
  function apply(o: THREE.Object3D, track: number[][], f: number) {
    const n = Math.min(track.length - 1, Math.floor(f)),
      a = track[n],
      b = track[Math.min(n + 1, track.length - 1)],
      t = f - Math.floor(f)
    const mix = (i: number) => a[i] + (b[i] - a[i]) * t
    o.position.set(mix(0), mix(1), mix(2))
    o.quaternion.copy(q.set(a[3], a[4], a[5], a[6]).slerp(target.set(b[3], b[4], b[5], b[6]), t))
    o.scale.set(mix(7), mix(8), mix(9))
    return track === data.camera ? mix(10) : 0
  }
  return {
    scene,
    camera,
    emblem(image: HTMLCanvasElement | HTMLImageElement) {
      const panel = document.createElement('canvas')
      const resolution = Math.min(
        1024,
        Math.max(256, 2 ** Math.ceil(Math.log2(Math.max(image.width, image.height))))
      )
      panel.width = panel.height = resolution
      const span = custom ? resolution * 0.67 : resolution
      const scale = span / Math.max(image.width, image.height)
      const w = image.width * scale,
        h = image.height * scale
      panel.getContext('2d')!.drawImage(image, (resolution - w) / 2, (resolution - h) / 2, w, h)
      const tex = new THREE.CanvasTexture(panel)
      tex.minFilter = THREE.LinearFilter
      tex.generateMipmaps = true
      tex.minFilter = THREE.LinearMipMapLinearFilter
      tex.needsUpdate = true
      ownedTextures.push(tex)
      const front = materials['Front Logo']
      front.map = tex
      front.visible = true
      front.needsUpdate = true
      const c = document.createElement('canvas')
      c.width = c.height = 128
      const ctx = c.getContext('2d')!
      ctx.fillStyle = '#d8a84f'
      ctx.fillRect(0, 0, 128, 128)
      ctx.drawImage(image, 20, 20, 88, 88)
      const badge = new THREE.CanvasTexture(c)
      ownedTextures.push(badge)
      keyBadge.color.setHex(0xffffff)
      keyBadge.map = badge
      keyBadge.needsUpdate = true
      redraw()
    },
    frame(f: number, aspect: number, inspect: boolean, color?: string) {
      for (const { group, part } of parts) {
        apply(group, part.poses, f)
        if (part.name === '1.6 Competitive case key') group.visible = !inspect
      }
      const width = apply(camera, data.camera, f)
      const h = inspect ? 4.45 : Math.max(width / (16 / 9), width / aspect)
      camera.left = (-h * aspect) / 2
      camera.right = -camera.left
      camera.top = h / 2
      camera.bottom = -h / 2
      camera.updateProjectionMatrix()
      const intensity = color ? Math.min(1, Math.max(0, (f - 49) / 21)) : 0
      shaft.visible = intensity > 0
      tray.visible = intensity > 0
      trayMat.uniforms.strength.value = intensity * 0.8
      inside.intensity = intensity * 1.7
      if (color) {
        inside.color.set(color)
        trayMat.uniforms.tint.value.set(color)
      }
    },
    dispose() {
      for (const g of geometries) g.dispose()
      for (const m of Object.values(materials)) m.dispose()
      for (const t of ownedTextures) t.dispose()
      shaftGeo.dispose()
      shaftMat.dispose()
      trayGeo.dispose()
      trayMat.dispose()
    }
  }
}
