import { getCachedSkinModel } from '../skins/skin-model-cache'
import { lobbySequenceLabelFor } from './character-animation'
import { buildLobbyPresentation } from './lobby-presentation'
import { loadPlayerPreview } from './preview-model-fallback'
import { findLobbyAnimationDonor } from './lobby-animation-donor'
import { presentationModelPath, sourcePlayerModelPath } from './party-models'
import { useEffect, useRef, useState, type JSX } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import THREE from '../../libs/web-hlmv/lib/three'
import { parseModelCached } from '../../libs/web-hlmv/lib/modelDataParser'
import { buildTexture } from '../../libs/web-hlmv/lib/textureBuilder'
import { NF_CHROME } from '../../libs/web-hlmv/const/constants'
import {
  applyBoneNormals,
  applyBoneTransforms,
  createModelMaterial,
  createTexture
} from '../../libs/web-hlmv/lib/modelRenderer'
import { readFacesData } from '../../libs/web-hlmv/lib/geometryBuilder'
import type { PartyMember } from '../../../../shared/party'
import { ProfileRankInsignia } from '../../components/ui/ProfileRankInsignia'
import { isGrenadeWeapon } from '../skins/weapon-categories'
import {
  readCachedLobbyPresentation,
  writeCachedLobbyPresentation,
  type CachedLobbyPresentation
} from './lobby-model-cache'

export type PartySceneActor = {
  member: PartyMember
  modelPath: string
  fallbackModelPath: string
  weaponPath: string
  weaponSkinId: string | null
  weaponKey: string
  isLeader: boolean
  isCurrentPlayer: boolean
  forceWeaponSkinPreview?: boolean
}

type WeaponHand = 'left' | 'right'

type WeaponTransform = {
  hand?: WeaponHand
  modelRotation: readonly [number, number, number]
  handRotation: readonly [number, number, number]
  handOffset: readonly [number, number, number]
}

type LoadedScene = {
  actorKey: string
  actors: PartySceneActor[]
  playerPresentations: CachedLobbyPresentation[]
  weaponBuffers: (ArrayBuffer | null)[]
}

const LOBBY_MODEL_PREFIX = 'lobby/'
const LOBBY_PRESENTATION_CACHE_REVISION = 5
const MAX_CURRENT_PLAYER_POINTER_YAW = THREE.Math.degToRad(8)
const MAX_CURRENT_PLAYER_POINTER_PITCH = THREE.Math.degToRad(4)

const DEFAULT_WEAPON_TRANSFORM: WeaponTransform = {
  modelRotation: [0, 90, 90],
  handRotation: [0, 180, 0],
  handOffset: [21, 0, 4]
}

/** Shared placement for every grenade p_*.mdl. */
const GRENADE_WEAPON_TRANSFORM: WeaponTransform = {
  modelRotation: [0, 120, 90],
  handRotation: [0, 90, 0],
  handOffset: [4, 0, 3]
}

// Weapon placement is intentionally independent from animation families so each
// p_*.mdl can be calibrated without changing other guns that share ref_aim_*.
// A weapon may provide multiple transforms when it needs multiple model instances.
const WEAPON_TRANSFORM: Record<string, WeaponTransform | readonly WeaponTransform[]> = {
  ak47: {
    modelRotation: [0, 110, 90],
    handRotation: [0, 180, 0],
    handOffset: [21, 0, 0.5]
  },
  m4a1: {
    modelRotation: [0, -78, 90],
    handRotation: [0, 180, 0],
    handOffset: [11, 0, 2]
  },
  galil: {
    modelRotation: [0, 90, 90],
    handRotation: [0, 180, 0],
    handOffset: [21, 0, 4]
  },
  famas: {
    modelRotation: [0, 0, 180],
    handRotation: [0, 0, 0],
    handOffset: [9, 0, 1.5]
  },
  aug: {
    modelRotation: [90, 0, 0],
    handRotation: [0, 0, 0],
    handOffset: [2, 0, 1.5]
  },
  sg552: {
    modelRotation: [0, 90, 90],
    handRotation: [0, 180, 0],
    handOffset: [21, 0, 4]
  },
  awp: {
    modelRotation: [0, -75, 90],
    handRotation: [0, 180, 0],
    handOffset: [13, 0, 0.5]
  },
  scout: {
    modelRotation: [0, -75, 90],
    handRotation: [0, 180, 0],
    handOffset: [9, 0, 1]
  },
  g3sg1: {
    modelRotation: [0, -70, 90],
    handRotation: [0, 180, 0],
    handOffset: [10, 0, 1]
  },
  sg550: {
    modelRotation: [0, -90, 90],
    handRotation: [0, 180, 0],
    handOffset: [4, 0, 0.5]
  },
  mp5navy: {
    modelRotation: [0, -90, 90],
    handRotation: [0, 180, 90],
    handOffset: [-3, 1, 3]
  },
  tmp: {
    modelRotation: [0, 280, 90],
    handRotation: [0, 180, 0],
    handOffset: [3, -0.5, 1]
  },
  mac10: {
    modelRotation: [0, 280, 90],
    handRotation: [0, 180, 0],
    handOffset: [8, 1, 3]
  },
  ump45: {
    modelRotation: [0, -90, 90],
    handRotation: [0, 180, 0],
    handOffset: [2, -0.5, 0]
  },
  p90: {
    modelRotation: [0, -80, 90],
    handRotation: [0, 180, 0],
    handOffset: [0, 0, 4]
  },
  usp: {
    modelRotation: [0, 285, 90],
    handRotation: [0, 180, 0],
    handOffset: [7, 1, 0.5]
  },
  glock18: {
    modelRotation: [0, 285, 90],
    handRotation: [0, 180, 0],
    handOffset: [4, 0.5, 1]
  },
  p228: {
    modelRotation: [0, 280, 90],
    handRotation: [0, 180, 0],
    handOffset: [4, 1, 3]
  },
  deagle: {
    modelRotation: [0, 280, 90],
    handRotation: [0, 180, 0],
    handOffset: [4, 1, 3]
  },
  fiveseven: {
    modelRotation: [0, 270, 90],
    handRotation: [0, 180, 90],
    handOffset: [6, -0.5, 2.5]
  },
  elite: [
    {
      hand: 'right',
      modelRotation: [-90, 180, 0],
      handRotation: [0, 180, 0],
      handOffset: [5, 0, 3.5]
    },
    {
      hand: 'left',
      modelRotation: [90, 180, 0],
      handRotation: [0, 180, 0],
      handOffset: [5, -1, -3.5]
    }
  ],
  m3: {
    modelRotation: [0, 0, 90],
    handRotation: [0, 0, 0],
    handOffset: [15, 0, 1]
  },
  xm1014: {
    modelRotation: [0, 0, 90],
    handRotation: [0, 0, 0],
    handOffset: [15, 0, 1]
  },
  m249: {
    modelRotation: [90, 0, 90],
    handRotation: [0, 90, 0],
    handOffset: [1, 2.5, 4]
  },
  knife: {
    modelRotation: [0, -13, 90],
    handRotation: [90, 90, 90],
    handOffset: [4, -0.5, 1]
  },
  c4: {
    modelRotation: [0, 90, 90],
    handRotation: [0, 180, 0],
    handOffset: [21, 0, 4]
  }
}

const HOT_RENDER_REVISION = import.meta.hot
  ? ((import.meta.hot.data.partyModelSceneRevision as number | undefined) ?? 0) + 1
  : 0

if (import.meta.hot) {
  import.meta.hot.data.partyModelSceneRevision = HOT_RENDER_REVISION
}

const loadPlayerPresentation = async (
  actor: PartySceneActor,
  weaponKey: string
): Promise<CachedLobbyPresentation> => {
  const customSkinId = /^skin:([0-9a-f-]{36})$/i.exec(actor.modelPath)?.[1]
  const stockDonorPath = actor.modelPath.startsWith(LOBBY_MODEL_PREFIX)
    ? actor.modelPath
    : undefined
  return loadPlayerPreview(
    () =>
      customSkinId
        ? getCachedSkinModel(customSkinId)
        : window.api.models.read(sourcePlayerModelPath(actor.modelPath)),
    () => window.api.models.read(presentationModelPath(actor.fallbackModelPath)),
    async (playerBuffer) => {
      // Grenades retain the model's own weapon-specific aim sequence.
      const animationBuffer = isGrenadeWeapon(weaponKey)
        ? undefined
        : ((await findLobbyAnimationDonor(
            playerBuffer,
            weaponKey,
            stockDonorPath ?? actor.fallbackModelPath
          )) ?? undefined)
      const fingerprint = async (buffer: ArrayBuffer): Promise<string> =>
        Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buffer)), (byte) =>
          byte.toString(16).padStart(2, '0')
        ).join('')
      const [playerHash, animationHash] = await Promise.all([
        fingerprint(playerBuffer),
        animationBuffer ? fingerprint(animationBuffer) : 'own-animation'
      ])
      const cacheKey = `${LOBBY_PRESENTATION_CACHE_REVISION}:${playerHash}:${animationHash}:${lobbySequenceLabelFor(weaponKey)}`
      const cached = await readCachedLobbyPresentation(cacheKey)
      if (cached) return cached
      const presentation = buildLobbyPresentation(playerBuffer, weaponKey, animationBuffer)
      void writeCachedLobbyPresentation(cacheKey, presentation)
      return presentation
    }
  )
}

const isWeaponTransformArray = (
  value: WeaponTransform | readonly WeaponTransform[]
): value is readonly WeaponTransform[] => Array.isArray(value)

const weaponTransformsFor = (weaponKey: string): readonly WeaponTransform[] => {
  const configured = isGrenadeWeapon(weaponKey)
    ? GRENADE_WEAPON_TRANSFORM
    : (WEAPON_TRANSFORM[weaponKey] ?? DEFAULT_WEAPON_TRANSFORM)

  return isWeaponTransformArray(configured) ? configured : [configured]
}

const weaponKeyFromPath = (weaponPath: string): string | null => {
  const normalized = weaponPath.replace(/\\/g, '/').toLowerCase()
  const customMatch = normalized.match(/(?:^|\/)models\/16competitive\/([^/]+)\//)
  if (customMatch?.[1]) return customMatch[1]

  const stockMatch = normalized.match(/(?:^|\/)p_([^/]+)\.mdl$/)
  if (!stockMatch?.[1]) return null
  return stockMatch[1] === 'mp5' ? 'mp5navy' : stockMatch[1]
}

const DEFAULT_LOBBY_WEAPON_PATH = 'p_ak47.mdl'
const DEFAULT_LOBBY_WEAPON_KEY = 'ak47'

/** Keep the fallback model, animation, and transform on the same weapon. */
const loadLobbyWeapon = async (
  actor: PartySceneActor
): Promise<{ actor: PartySceneActor; weaponBuffer: ArrayBuffer | null }> => {
  const readWeapon = async (read: () => Promise<ArrayBuffer>): Promise<ArrayBuffer> => {
    const buffer = await read()
    parseModelCached(buffer)
    return buffer
  }
  if (actor.forceWeaponSkinPreview && actor.weaponSkinId) {
    try {
      return {
        actor,
        weaponBuffer: await readWeapon(() => window.api.skins.previewModel(actor.weaponSkinId!))
      }
    } catch {
      // Fall through to the local/stock weapon path when preview data is unavailable.
    }
  }
  try {
    return { actor, weaponBuffer: await readWeapon(() => window.api.models.read(actor.weaponPath)) }
  } catch {
    if (actor.weaponSkinId) {
      try {
        return {
          actor,
          weaponBuffer: await readWeapon(() => window.api.skins.previewModel(actor.weaponSkinId!))
        }
      } catch {
        // The skin may be unavailable to this account; use the stock fallback.
      }
    }
    const fallbackActor: PartySceneActor = {
      ...actor,
      weaponPath: DEFAULT_LOBBY_WEAPON_PATH,
      weaponKey: DEFAULT_LOBBY_WEAPON_KEY
    }
    return {
      actor: fallbackActor,
      // No installation is a valid menu state: show the bundled character alone.
      weaponBuffer: await readWeapon(() => window.api.models.read(DEFAULT_LOBBY_WEAPON_PATH)).catch(
        () => null
      )
    }
  }
}

const addMesh = (
  group: THREE.Group,
  positions: THREE.BufferAttribute,
  uv: THREE.BufferAttribute,
  texture: Uint8ClampedArray | undefined,
  textureInfo: { width: number; height: number; flags?: number } | undefined
): THREE.Mesh => {
  const geometry = new THREE.BufferGeometry()
  geometry.addAttribute('position', new THREE.BufferAttribute(new Float32Array(positions.array), 3))
  geometry.addAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv.array), 2))
  const material = createModelMaterial(
    texture && textureInfo
      ? createTexture(texture, textureInfo.width, textureInfo.height)
      : undefined,
    textureInfo?.flags
  )
  // Lobby animation is CPU-skinned; no GPU skeleton or morph targets are attached.
  material.skinning = false
  material.morphTargets = false
  if ((textureInfo?.flags ?? 0) & NF_CHROME) geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.userData.baseOpacity = material.opacity
  group.add(mesh)
  return mesh
}

// Exposed for the local nameplate and insignia design preview.
// eslint-disable-next-line react-refresh/only-export-components
export const createNameplate = (actor: PartySceneActor): THREE.Sprite => {
  // Size the texture for the widest line so long military ranks stay readable.
  const canvas = document.createElement('canvas')
  canvas.height = 180
  const context = canvas.getContext('2d')!
  const titleFontSize = 54
  context.font = `700 ${titleFontSize}px sans-serif`
  const usernameWidth = context.measureText(actor.member.username).width
  const rankLabel =
    actor.member.level && actor.member.levelTitle
      ? `LEVEL ${actor.member.level} · ${actor.member.levelTitle.toUpperCase()}`
      : ''
  context.font = '700 27px sans-serif'
  const rankWidth = context.measureText(rankLabel).width
  const mmrLabel = `${actor.member.mmr} MMR${actor.isCurrentPlayer ? ' · YOU' : ''}${actor.isLeader ? ' · LEADER' : ''}`
  context.font = '600 27px sans-serif'
  const mmrWidth = context.measureText(mmrLabel).width
  canvas.width = Math.ceil(
    Math.min(760, Math.max(480, usernameWidth + 175, rankWidth + 160, mmrWidth + 160))
  )

  context.textAlign = 'left'
  context.textBaseline = 'middle'
  context.shadowColor = 'rgba(0, 0, 0, 0.95)'
  context.shadowBlur = 10
  context.shadowOffsetY = 3
  context.strokeStyle = 'rgba(0, 0, 0, 0.65)'
  context.lineWidth = 2
  context.lineJoin = 'round'
  context.fillStyle = '#ffffff'
  context.font = `700 ${titleFontSize}px sans-serif`
  context.strokeText(actor.member.username, 133, 49, canvas.width - 155)
  context.fillText(actor.member.username, 133, 49, canvas.width - 155)
  if (rankLabel) {
    context.fillStyle = '#f4e5c7'
    context.font = '700 27px sans-serif'
    context.strokeText(rankLabel, 133, 97, canvas.width - 155)
    context.fillText(rankLabel, 133, 97, canvas.width - 155)
  }
  context.fillStyle = '#e2e8f0'
  context.font = '600 27px sans-serif'
  context.strokeText(mmrLabel, 133, 135, canvas.width - 155)
  context.fillText(mmrLabel, 133, 135, canvas.width - 155)
  context.shadowColor = 'transparent'
  if (
    actor.member.xpIntoLevel !== undefined &&
    actor.member.xpForNextLevel !== undefined &&
    actor.member.xpForNextLevel > 0
  ) {
    const progress = Math.max(
      0,
      Math.min(1, actor.member.xpIntoLevel / actor.member.xpForNextLevel)
    )
    const barWidth = canvas.width - 160
    context.fillStyle = 'rgba(255, 255, 255, 0.28)'
    context.fillRect(133, 159, barWidth, 5)
    context.fillStyle = actor.isCurrentPlayer ? '#38bdf8' : '#d6ad64'
    context.fillRect(133, 159, barWidth * progress, 5)
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  if (actor.member.level && actor.member.levelTitle) {
    const markup = renderToStaticMarkup(
      <ProfileRankInsignia level={actor.member.level} title={actor.member.levelTitle} />
    ).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" ')
    const badge = new Image()
    badge.onload = (): void => {
      context.save()
      context.shadowColor = 'rgba(0, 0, 0, 0.85)'
      context.shadowBlur = 7
      context.shadowOffsetX = 0
      context.shadowOffsetY = 3
      context.drawImage(badge, 26, 39, 98, 98)
      context.restore()
      texture.needsUpdate = true
    }
    badge.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
  }
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false
    })
  )
  sprite.renderOrder = 10
  const height = 8.5
  sprite.scale.set((canvas.width / canvas.height) * height, height, 1)
  return sprite
}

const setActorOpacity = (actor: THREE.Group, opacity: number): void => {
  actor.traverse((object) => {
    if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.Sprite)) return
    const materials = Array.isArray(object.material) ? object.material : [object.material]
    materials.forEach((material) => {
      material.transparent = true
      material.opacity = opacity * ((object.userData.baseOpacity as number | undefined) ?? 1)
    })
  })
}

const randomAnimationPhase = (): number => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

const createActor = (
  actor: PartySceneActor,
  player: CachedLobbyPresentation,
  weaponBuffer: ArrayBuffer | null,
  showNameplate: boolean
): THREE.Group => {
  const presentationWeaponKey = weaponKeyFromPath(actor.weaponPath) ?? actor.weaponKey
  const weaponTransforms = weaponTransformsFor(presentationWeaponKey)
  const group = new THREE.Group()

  player.meshes.forEach(({ animationFrames, upperBodyMask, uv, textureIndex }) => {
    const texture = player.textures[textureIndex]
    const frameAttributes = animationFrames.map((frame) => new THREE.BufferAttribute(frame, 3))
    const mesh = addMesh(
      group,
      frameAttributes[0],
      new THREE.BufferAttribute(uv, 2),
      texture?.pixels,
      texture
    )
    mesh.userData.animationFrames = frameAttributes
    mesh.userData.upperBodyMask = upperBodyMask
  })

  if (weaponBuffer) {
    const weapon = parseModelCached(weaponBuffer)
    const weaponTextures = weapon.textures.map((texture) => buildTexture(weaponBuffer, texture))
    const playerBoneIndices = new Map(player.boneNames.map((boneName, index) => [boneName, index]))
    const rightHandBone = player.boneNames.findIndex((boneName) => boneName.includes('r hand'))
    const leftHandBone = player.boneNames.findIndex((boneName) => boneName.includes('l hand'))

    weaponTransforms.forEach((weaponTransform) => {
      const requestedHandBone = weaponTransform.hand === 'left' ? leftHandBone : rightHandBone
      const handBone = requestedHandBone >= 0 ? requestedHandBone : rightHandBone
      const sourceRotation = new THREE.Matrix4().makeRotationFromEuler(
        new THREE.Euler(
          ...weaponTransform.modelRotation.map((degrees) => THREE.Math.degToRad(degrees))
        )
      )
      const weaponBoneMap = weapon.bones.map((bone) =>
        weaponTransform.hand
          ? handBone
          : (playerBoneIndices.get(bone.name.toLowerCase()) ?? handBone)
      )

      weapon.meshes.forEach((bodyPart, bodyPartIndex) =>
        bodyPart.forEach((subModel, subModelIndex) =>
          subModel.forEach((sourceMesh, meshIndex) => {
            const textureIndex = weapon.skinRef[sourceMesh.skinRef]
            const textureInfo = weapon.textures[textureIndex]
            const { vertices, uv, indices } = readFacesData(
              weapon.triangles[bodyPartIndex][subModelIndex][meshIndex],
              weapon.vertices[bodyPartIndex][subModelIndex],
              textureInfo ?? { width: 1, height: 1 }
            )
            const positioned = new Float32Array(vertices.length)
            for (let index = 0; index < vertices.length; index += 3) {
              const vertex = new THREE.Vector3(
                vertices[index],
                vertices[index + 1],
                vertices[index + 2]
              ).applyMatrix4(sourceRotation)
              positioned[index] = vertex.x
              positioned[index + 1] = vertex.y
              positioned[index + 2] = vertex.z
            }
            const boneBuffer = Uint8Array.from(
              weapon.vertBoneBuffer[bodyPartIndex][subModelIndex],
              (boneIndex) => weaponBoneMap[boneIndex] ?? handBone
            )
            const sourceNormals = weapon.normals?.[bodyPartIndex]?.[subModelIndex]
            const normalBindings = weapon.normBoneBuffer?.[bodyPartIndex]?.[subModelIndex]
            const chromeFaces =
              textureInfo?.flags & NF_CHROME && sourceNormals && normalBindings
                ? readFacesData(
                    weapon.triangles[bodyPartIndex][subModelIndex][meshIndex],
                    sourceNormals,
                    textureInfo,
                    1
                  )
                : undefined
            const rotatedNormals = chromeFaces?.vertices.slice()
            if (rotatedNormals) {
              for (let index = 0; index < rotatedNormals.length; index += 3) {
                const normal = new THREE.Vector3()
                  .set(rotatedNormals[index], rotatedNormals[index + 1], rotatedNormals[index + 2])
                  .transformDirection(sourceRotation)
                rotatedNormals.set([normal.x, normal.y, normal.z], index)
              }
            }
            const normalBoneBuffer = normalBindings
              ? Uint8Array.from(normalBindings, (boneIndex) => weaponBoneMap[boneIndex] ?? handBone)
              : undefined
            const normalFrames: THREE.BufferAttribute[] = []
            const animationFrames = player.boneTransforms.map((playerBones) => {
              const handTransform = new THREE.Matrix4().fromArray(
                playerBones[handBone] as unknown as number[]
              )
              const handRotation = handTransform
                .clone()
                .multiply(
                  new THREE.Matrix4().makeRotationFromEuler(
                    new THREE.Euler(
                      ...weaponTransform.handRotation.map((degrees) => THREE.Math.degToRad(degrees))
                    )
                  )
                )
                .multiply(new THREE.Matrix4().getInverse(handTransform))
              const handOrigin = new THREE.Vector3().setFromMatrixPosition(handTransform)
              const handOffset = new THREE.Vector3(...weaponTransform.handOffset)
                .applyMatrix4(handTransform)
                .sub(handOrigin)
              if (chromeFaces && rotatedNormals && normalBoneBuffer) {
                const normals = applyBoneNormals(
                  rotatedNormals,
                  chromeFaces.indices,
                  normalBoneBuffer,
                  playerBones
                )
                for (let index = 0; index < normals.length; index += 3) {
                  const normal = new THREE.Vector3()
                    .set(normals[index], normals[index + 1], normals[index + 2])
                    .transformDirection(handRotation)
                  normals.set([normal.x, normal.y, normal.z], index)
                }
                normalFrames.push(new THREE.BufferAttribute(normals, 3))
              }
              const skinned = applyBoneTransforms(positioned, indices, boneBuffer, playerBones)
              for (let index = 0; index < skinned.length; index += 3) {
                const vertex = new THREE.Vector3(
                  skinned[index],
                  skinned[index + 1],
                  skinned[index + 2]
                ).applyMatrix4(handRotation)
                skinned[index] = vertex.x + handOffset.x
                skinned[index + 1] = vertex.y + handOffset.y
                skinned[index + 2] = vertex.z + handOffset.z
              }
              return new THREE.BufferAttribute(skinned, 3)
            })
            const mesh = addMesh(
              group,
              animationFrames[0] ?? new THREE.BufferAttribute(positioned, 3),
              new THREE.BufferAttribute(uv, 2),
              weaponTextures[textureIndex],
              textureInfo
            )
            mesh.userData.animationFrames = animationFrames
            mesh.userData.followsUpperBody = true
            if (normalFrames.length) {
              mesh.userData.normalFrames = normalFrames
              ;(mesh.geometry as THREE.BufferGeometry).addAttribute(
                'normal',
                normalFrames[0].clone()
              )
            }
          })
        )
      )
    })
  }
  group.rotation.x = THREE.Math.degToRad(-90)
  group.rotation.z = THREE.Math.degToRad(-90)
  group.updateMatrixWorld(true)
  const bounds = new THREE.Box3().setFromObject(group)
  group.position.y = (bounds.min.y - bounds.max.y) / 2
  group.updateMatrixWorld(true)
  if (showNameplate) {
    const nameplate = createNameplate(actor)
    const centeredBounds = new THREE.Box3().setFromObject(group)
    const nameplatePosition = centeredBounds
      .getCenter(new THREE.Vector3())
      .setY(centeredBounds.min.y + (centeredBounds.max.y - centeredBounds.min.y) * 0.31)
    group.worldToLocal(nameplatePosition)
    nameplate.position.copy(nameplatePosition)
    group.add(nameplate)
  }
  group.userData.animationFps = player.fps
  group.userData.animationFrameCount = player.frameCount
  const animationDurationMilliseconds =
    player.fps > 0 && player.frameCount > 0 ? (player.frameCount / player.fps) * 1_000 : 0
  group.userData.animationStartedAt =
    performance.now() - randomAnimationPhase() * animationDurationMilliseconds
  group.userData.upperBodyPivots = player.upperBodyPivots
  return group
}

interface PartyModelSceneProps {
  onStatus?: (status: PartySceneStatus) => void
  actors: PartySceneActor[]
  sourceRevision?: string | number
  className?: string
  showNameplates?: boolean
  verticalOffset?: number
  cameraDistance?: number
  followPointer?: boolean
  maxFrameRate?: number
  /** Stops drawing once the first frame is on screen, e.g. while the scene is only a backdrop. */
  paused?: boolean
}

export type PartySceneStatus = 'loading' | 'ready' | 'error'

export function PartyModelScene({
  actors,
  onStatus,
  sourceRevision,
  className,
  showNameplates = true,
  verticalOffset = -45,
  cameraDistance = 170,
  followPointer = true,
  maxFrameRate,
  paused = false
}: PartyModelSceneProps): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const pausedRef = useRef(paused)
  const resumeRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    pausedRef.current = paused
    if (!paused) resumeRef.current?.()
  }, [paused])
  const actorsRef = useRef(actors)
  const [loadedScene, setLoadedScene] = useState<LoadedScene | null>(null)
  const actorKey = actors
    .map(
      ({
        member,
        modelPath,
        weaponPath,
        weaponSkinId,
        weaponKey,
        isCurrentPlayer,
        isLeader,
        forceWeaponSkinPreview
      }) =>
        `${member.id}:${member.username}:${member.mmr}:${member.level ?? ''}:${member.levelTitle ?? ''}:${member.xpIntoLevel ?? ''}:${member.xpForNextLevel ?? ''}:${modelPath}:${weaponPath}:${weaponSkinId ?? ''}:${weaponKey}:${isLeader}:${isCurrentPlayer}:${forceWeaponSkinPreview === true}`
    )
    .join('|')

  useEffect(() => {
    actorsRef.current = actors
  }, [actors])

  useEffect(() => {
    let active = true
    onStatus?.('loading')
    const loadKey = actorKey
    const actorsSnapshot = [...actorsRef.current]
    void Promise.all(
      actorsSnapshot.map(async (actor) => {
        const loadedWeapon = await loadLobbyWeapon(actor)
        const presentationWeaponKey =
          weaponKeyFromPath(loadedWeapon.actor.weaponPath) ?? loadedWeapon.actor.weaponKey
        const playerPresentation = await loadPlayerPresentation(
          loadedWeapon.actor,
          presentationWeaponKey
        )
        return {
          actor: loadedWeapon.actor,
          playerPresentation,
          weaponBuffer: loadedWeapon.weaponBuffer
        }
      })
    )
      .then((loaded) => {
        if (!active) return
        setLoadedScene({
          actorKey: loadKey,
          actors: loaded.map(({ actor }) => actor),
          playerPresentations: loaded.map(({ playerPresentation }) => playerPresentation),
          weaponBuffers: loaded.map(({ weaponBuffer }) => weaponBuffer)
        })
      })
      .catch((error: unknown) => {
        if (!active) return
        console.error('[Lobby] Could not load party scene models', error)
        onStatus?.('error')
      })
    return () => {
      active = false
    }
  }, [actorKey, sourceRevision, onStatus])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !loadedScene || loadedScene.actorKey !== actorKey) return
    if (loadedScene.playerPresentations.length !== loadedScene.actors.length) return
    if (loadedScene.weaponBuffers.length !== loadedScene.actors.length) return
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 2000)
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    } catch (error) {
      console.error(
        '[Lobby] Could not initialize the 3D scene; leaving the lobby UI available',
        error
      )
      onStatus?.('error')
      return
    }
    const ambient = new THREE.AmbientLight(0xffffff, 1.2)
    scene.add(ambient)
    const sceneActors = loadedScene.actors
    const formation = [
      { x: 0, z: 24 },
      { x: 31, z: 2 },
      { x: -31, z: 2 },
      { x: 60, z: -20 },
      { x: -60, z: -20 }
    ] as const
    const actorsToFade: THREE.Group[] = []
    let currentPlayerActor: THREE.Group | null = null
    sceneActors.forEach((actor, index) => {
      const playerPresentation = loadedScene.playerPresentations[index]
      const weaponBuffer = loadedScene.weaponBuffers[index]
      if (!playerPresentation) return
      const model = createActor(actor, playerPresentation, weaponBuffer, showNameplates)
      setActorOpacity(model, 0)
      const pivot = new THREE.Group()
      model.position.set(0, 0, 0)
      // GoldSrc player MDLs do not share a consistent local origin. Center a
      // solo actor from its actual geometry while leaving the tuned five-player
      // formation exactly as-is.
      pivot.position.x = formation[index]?.x
      pivot.position.y = verticalOffset
      pivot.position.z = formation[index]?.z ?? 2
      pivot.add(model)
      scene.add(pivot)
      if (followPointer && actor.isCurrentPlayer) {
        currentPlayerActor = model
        model.updateMatrixWorld(true)
        model.userData.pointerYawAxis = new THREE.Vector3(0, 1, 0)
          .applyQuaternion(model.getWorldQuaternion(new THREE.Quaternion()).inverse())
          .normalize()
        model.userData.pointerPitchAxis = new THREE.Vector3(1, 0, 0)
          .applyQuaternion(model.getWorldQuaternion(new THREE.Quaternion()).inverse())
          .normalize()
      }
      actorsToFade.push(model)
    })
    camera.position.set(0, 22.5, cameraDistance)
    camera.lookAt(new THREE.Vector3(0, 0, 0))
    let targetCurrentPlayerYaw = 0
    let targetCurrentPlayerPitch = 0
    const handlePointerMove = (event: PointerEvent): void => {
      const bounds = canvas.getBoundingClientRect()
      if (bounds.width <= 0 || bounds.height <= 0) return
      const normalizedX = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))
      const normalizedY = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))
      targetCurrentPlayerYaw = (normalizedX * 2 - 1) * MAX_CURRENT_PLAYER_POINTER_YAW
      targetCurrentPlayerPitch = (0.5 - normalizedY) * 2 * MAX_CURRENT_PLAYER_POINTER_PITCH
    }
    if (followPointer) window.addEventListener('pointermove', handlePointerMove)
    let hasSize = false
    const resize = () => {
      const bounds = canvas.getBoundingClientRect()
      hasSize = bounds.width > 0 && bounds.height > 0
      if (!hasSize) return
      camera.aspect = bounds.width / bounds.height
      camera.updateProjectionMatrix()
      renderer.setSize(bounds.width, bounds.height, false)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()
    let frame = 0
    let lastFrameAt = -Infinity
    const frameInterval = maxFrameRate ? 1000 / Math.max(1, maxFrameRate) : 0
    const fadeStartedAt = performance.now()
    let currentPlayerYaw = 0
    let currentPlayerPitch = 0
    let reportedReady = false
    const render = () => {
      // A paused scene keeps its last picture and costs nothing until resumed.
      if (pausedRef.current && reportedReady) {
        frame = 0
        return
      }
      frame = requestAnimationFrame(render)
      if (!hasSize || renderer.getContext().isContextLost()) return
      const now = performance.now()
      if (now - lastFrameAt < frameInterval) return
      lastFrameAt = now
      currentPlayerYaw += (targetCurrentPlayerYaw - currentPlayerYaw) * 0.06
      currentPlayerPitch += (targetCurrentPlayerPitch - currentPlayerPitch) * 0.06
      const opacity = Math.min((performance.now() - fadeStartedAt) / 450, 1)
      actorsToFade.forEach((actor) => {
        setActorOpacity(actor, opacity)
        const fps = actor.userData.animationFps as number
        const frameCount = actor.userData.animationFrameCount as number
        if (fps <= 0 || frameCount <= 0) return
        const sequenceTime = ((now - (actor.userData.animationStartedAt as number)) / 1000) * fps
        const frame = Math.floor(sequenceTime) % frameCount
        const nextFrame = (frame + 1) % frameCount
        const frameProgress = sequenceTime - Math.floor(sequenceTime)
        const upperBodyPivots = actor.userData.upperBodyPivots as Float32Array[] | undefined
        const sourcePivot = upperBodyPivots?.[frame]
        const nextPivot = upperBodyPivots?.[nextFrame]
        const followsPointer = followPointer && actor === currentPlayerActor
        const upperBodyPivot = followsPointer
          ? new THREE.Vector3(
              sourcePivot && nextPivot
                ? sourcePivot[0] + (nextPivot[0] - sourcePivot[0]) * frameProgress
                : 0,
              sourcePivot && nextPivot
                ? sourcePivot[1] + (nextPivot[1] - sourcePivot[1]) * frameProgress
                : 0,
              sourcePivot && nextPivot
                ? sourcePivot[2] + (nextPivot[2] - sourcePivot[2]) * frameProgress
                : 0
            )
          : null
        const pointerRotation = followsPointer
          ? new THREE.Matrix4()
              .makeRotationAxis(
                (actor.userData.pointerYawAxis as THREE.Vector3 | undefined) ??
                  new THREE.Vector3(0, 1, 0),
                currentPlayerYaw
              )
              .multiply(
                new THREE.Matrix4().makeRotationAxis(
                  (actor.userData.pointerPitchAxis as THREE.Vector3 | undefined) ??
                    new THREE.Vector3(1, 0, 0),
                  currentPlayerPitch
                )
              )
          : null
        const pointerVertex = followsPointer ? new THREE.Vector3() : null
        actor.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return
          const frames = object.userData.animationFrames as THREE.BufferAttribute[] | undefined
          const position = (object.geometry as THREE.BufferGeometry).getAttribute('position') as
            THREE.BufferAttribute | undefined
          const sourcePosition = frames?.[frame]
          const nextPosition = frames?.[nextFrame]
          if (!sourcePosition || !nextPosition || !position) return
          const target = position.array as Float32Array
          const current = sourcePosition.array as ArrayLike<number>
          const next = nextPosition.array as ArrayLike<number>
          const upperBodyMask = object.userData.upperBodyMask as Uint8Array | undefined
          const followsUpperBody = object.userData.followsUpperBody === true
          for (let index = 0; index < target.length; index += 3) {
            const x = current[index] + (next[index] - current[index]) * frameProgress
            const y = current[index + 1] + (next[index + 1] - current[index + 1]) * frameProgress
            const z = current[index + 2] + (next[index + 2] - current[index + 2]) * frameProgress
            const shouldFollowPointer =
              followsPointer && (followsUpperBody || upperBodyMask?.[index / 3] === 1)
            if (shouldFollowPointer && pointerVertex && upperBodyPivot && pointerRotation) {
              pointerVertex
                .set(x, y, z)
                .sub(upperBodyPivot)
                .applyMatrix4(pointerRotation)
                .add(upperBodyPivot)
              target[index] = pointerVertex.x
              target[index + 1] = pointerVertex.y
              target[index + 2] = pointerVertex.z
            } else {
              target[index] = x
              target[index + 1] = y
              target[index + 2] = z
            }
          }
          position.needsUpdate = true
          const normalFrames = object.userData.normalFrames as THREE.BufferAttribute[] | undefined
          const normal = (object.geometry as THREE.BufferGeometry).getAttribute('normal') as
            THREE.BufferAttribute | undefined
          if (normalFrames?.[frame] && normalFrames[nextFrame] && normal) {
            const currentNormals = normalFrames[frame].array
            const nextNormals = normalFrames[nextFrame].array
            const vector = new THREE.Vector3()
            for (let index = 0; index < normal.array.length; index += 3) {
              vector
                .set(
                  currentNormals[index] +
                    (nextNormals[index] - currentNormals[index]) * frameProgress,
                  currentNormals[index + 1] +
                    (nextNormals[index + 1] - currentNormals[index + 1]) * frameProgress,
                  currentNormals[index + 2] +
                    (nextNormals[index + 2] - currentNormals[index + 2]) * frameProgress
                )
                .normalize()
              if (followsPointer && followsUpperBody && pointerRotation)
                vector.transformDirection(pointerRotation)
              vector.toArray(normal.array, index)
            }
            normal.needsUpdate = true
          }
        })
      })
      try {
        renderer.render(scene, camera)
        if (!reportedReady) {
          reportedReady = true
          onStatus?.('ready')
        }
      } catch (error) {
        cancelAnimationFrame(frame)
        onStatus?.('error')
        console.error('[Lobby] Could not render party scene', error)
      }
    }
    render()
    resumeRef.current = () => {
      if (frame === 0) render()
    }
    // Resizing clears the canvas; a paused scene draws its still picture again.
    const repaint = new ResizeObserver(() => {
      if (frame !== 0 || !reportedReady || !hasSize) return
      try {
        renderer.render(scene, camera)
      } catch {
        // The running loop reports render failures once it resumes.
      }
    })
    repaint.observe(canvas)
    const lost = (): void => {
      reportedReady = false
      onStatus?.('error')
    }
    const restored = (): void => {
      reportedReady = false
      onStatus?.('loading')
    }
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', restored)
    return () => {
      resumeRef.current = null
      repaint.disconnect()
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', restored)
      cancelAnimationFrame(frame)
      if (followPointer) window.removeEventListener('pointermove', handlePointerMove)
      observer.disconnect()
      const geometries = new Set<THREE.BufferGeometry>()
      const materials = new Set<THREE.Material>()
      const textures = new Set<THREE.Texture>()
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) geometries.add(object.geometry as THREE.BufferGeometry)
        if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
          const ownedMaterials = Array.isArray(object.material)
            ? object.material
            : [object.material]
          for (const material of ownedMaterials) {
            materials.add(material)
            for (const value of Object.values(material)) {
              if (value instanceof THREE.Texture) textures.add(value)
            }
          }
        }
      })
      geometries.forEach((geometry) => geometry.dispose())
      materials.forEach((material) => material.dispose())
      textures.forEach((texture) => texture.dispose())
      renderer.dispose()
      // A weapon change reuses this canvas; only release its context after unmount.
      if (!canvas.isConnected) renderer.forceContextLoss()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    actorKey,
    loadedScene,
    HOT_RENDER_REVISION,
    showNameplates,
    verticalOffset,
    cameraDistance,
    followPointer,
    maxFrameRate,
    onStatus
  ])

  return <canvas ref={canvasRef} className={className} aria-label="Party model scene" />
}
