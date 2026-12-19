import { fullColorPreviewTextures } from '../lib/sticker-atlas'
/* eslint-disable react-hooks/exhaustive-deps */
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-nocheck bad types

import { NF_CHROME } from '../const/constants'
import { previewMeshVisible } from '../lib/preview-mesh-visibility'
import { skinPreviewHiddenTextures } from '../../../../../shared/skin-preview-hidden-textures'
import { resolveAnimationIndex } from '../../../features/party/character-animation'
import * as React from 'react'
import { ModelData, parseModelCached } from '../lib/modelDataParser'
import { buildTexture } from '../lib/textureBuilder'
import {
  prepareRenderData,
  createModelMeshes,
  createContainer,
  createTexture,
  createModelMaterial,
  applyBoneTransforms,
  applyRootBoneRotation
} from '../lib/modelRenderer'
import { readFacesData } from '../lib/geometryBuilder'
import { createModelController, ModelController } from '../lib/modelController'
import {
  createOrbitControls,
  createRenderer,
  createCamera,
  createLights,
  createTimer,
  createScene
} from '../lib/screneRenderer'
import { calcRotations } from '../lib/geometryTransformer'
import { retargetLobbyAnimation } from '../../../features/party/lobby-animation-retarget'
import THREE from '../lib/three'
import { createMuzzleFlash, updateMuzzleFlash, type MuzzleFlashSource } from '../lib/muzzle-flash'

export type WindowSize = {
  width: number
  height: number
}

export type ModelViewerCamera = {
  position?: readonly [number, number, number]
  target?: readonly [number, number, number]
  /** Direction from the model center when automatically framing a model. */
  direction?: readonly [number, number, number]
  /** Framing scale; values below 1 move the initial camera closer. */
  distanceMultiplier?: number
  /** Height to look at, as a fraction of the model bounds from the bottom (0.5 = center). */
  focusHeight?: number
  /**
   * Frame around a bone instead of the bounds, which vary with a model's optional body parts.
   * `below` lowers the view center from the bone and `viewHeight` is the visible height, both
   * in model units. Falls back to the bounds framing when no bone name contains `name`.
   */
  focusBone?: { name: string; below: number; viewHeight: number }
  fov?: number
  near?: number
  far?: number
}

type WindowSizeSensorProps = {
  target?: HTMLElement | null
  onChange?: (size: WindowSize) => void
  children: (state: WindowSize) => React.ReactNode
}

export const WindowSizeSensor = ({
  target,
  onChange,
  children
}: WindowSizeSensorProps): React.JSX.Element => {
  const [size, setSize] = React.useState<WindowSize>({
    width: 1,
    height: 1
  })

  // Keep a mutable reference to the latest onChange callback
  // so we don't need to add it to the useEffect dependency array.
  const onChangeRef = React.useRef(onChange)
  React.useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  React.useEffect(() => {
    const handleResize = (): void => {
      const bounds = target?.getBoundingClientRect()
      const newSize = bounds
        ? { width: bounds.width, height: bounds.height }
        : { width: window.innerWidth, height: window.innerHeight }

      setSize(newSize)

      if (onChangeRef.current) {
        onChangeRef.current(newSize)
      }
    }

    // Call it once on mount to ensure the Three.js renderer and camera
    // get correctly sized before the user resizes the window for the first time.
    handleResize()

    const resizeObserver = target ? new ResizeObserver(handleResize) : undefined
    if (target) resizeObserver?.observe(target)
    window.addEventListener('resize', handleResize)

    return () => {
      resizeObserver?.disconnect()
      window.removeEventListener('resize', handleResize)
    }
  }, [target])

  // Execute the render prop function, passing the current width and height
  return <>{children(size)}</>
}

const useAnimationFrame = function <T extends (...args: unknown[]) => void>(callback: T): void {
  const callbackRef = React.useRef(callback)
  React.useEffect(() => (callbackRef.current = callback), [callback])

  const loop = (): void => {
    frameRef.current = requestAnimationFrame(loop)

    callbackRef.current()
  }

  const frameRef = React.useRef<number>(null)

  React.useLayoutEffect(() => {
    frameRef.current = requestAnimationFrame(loop)

    return () => cancelAnimationFrame(frameRef.current!)
  }, [])
}

type Props = {
  hideHandHelpers?: boolean
  hiddenTextures?: readonly string[]
  modelBuffer: ArrayBuffer
  modelRootBoneRotation?: readonly [number, number, number]
  /** Optional static world-model companion, positioned in the primary model's coordinate space. */
  attachedModelBuffer?: ArrayBuffer
  attachedModelRotation?: readonly [number, number, number]
  /** Additional companion rotation applied in the player hand's coordinate space. */
  attachedModelHandRotation?: readonly [number, number, number]
  /** Hand-local XYZ delta applied after companion bone merging. */
  attachedModelHandOffset?: readonly [number, number, number]
  /** Bundled lobby model whose idle sequence replaces a matching character rig's own. */
  lobbyAnimation?: { donorBuffer: ArrayBuffer; weaponKey: string }
  setModelController: (controller: ModelController) => void
  setModelData: (modelData: ModelData) => void
  camera?: ModelViewerCamera
  cameraLocked?: boolean
  animation?: string | number | readonly string[]
  onMuzzlePosition?: (x: number, y: number, visible: boolean) => void
  muzzleFlash?: MuzzleFlashSource
  firstPerson?: boolean
  animationSequences?: readonly number[]
  animationRestart?: number
  playOnce?: boolean
  onAnimationEnd?: () => void
  freezeAnimation?: boolean
  maxFrameRate?: number
  presentationRotation?: readonly [number, number, number]
  disableZoom?: boolean
  lockCameraDistance?: boolean
  /** Restricts orbit around the initial face by this many radians on each side. */
  orbitAngleLimit?: number
  rotateSpeed?: number
  onFirstFrame?: (canvas: HTMLCanvasElement) => void
  className?: string
}

export const Renderer = (props: Props): React.JSX.Element => {
  // Canvas reference
  const [canvas, setCanvas] = React.useState<HTMLCanvasElement | null>(null)
  const [viewport, setViewport] = React.useState<HTMLDivElement | null>(null)
  const hasRenderedFirstFrame = React.useRef(false)
  const lastSlowFrameLogAt = React.useRef(0)
  const lastRenderAt = React.useRef(0)
  const orbitDistance = React.useRef<number | null>(null)
  const canvasRef = React.useCallback((element: HTMLCanvasElement | null) => {
    setCanvas(element)
  }, [])

  // Camera
  const camera = React.useMemo(() => createCamera(), [])
  // Timer
  const timer = React.useMemo(() => createTimer(), [])
  const scene = React.useMemo(() => createScene(), [])

  // Three renderer
  const renderer: THREE.WebGLRenderer | null = React.useMemo(() => {
    if (!canvas) {
      return null
    }

    console.info('[HLMV] Creating WebGL renderer')
    return createRenderer(canvas, Boolean(props.onFirstFrame))
  }, [canvas, props.onFirstFrame])

  // Orbit controller
  const orbitControls: THREE.OrbitControls | null = React.useMemo(() => {
    if (!canvas || props.cameraLocked) {
      return null
    }

    return createOrbitControls(
      camera,
      canvas,
      props.disableZoom,
      props.orbitAngleLimit !== undefined,
      props.rotateSpeed
    )
  }, [
    camera,
    canvas,
    props.cameraLocked,
    props.disableZoom,
    props.orbitAngleLimit,
    props.rotateSpeed
  ])

  React.useEffect(
    () => () => {
      orbitControls?.dispose()
      renderer?.dispose()
      renderer?.forceContextLoss()
    },
    [orbitControls, renderer]
  )

  // Scene lights
  // Note: you can pass lights color to arguments
  const lights = React.useMemo(() => createLights(), [])

  React.useEffect(() => {
    if (!canvas) {
      return
    }

    const onWebglContextLost = (event: Event): void => {
      event.preventDefault()
      console.error('[HLMV] WebGL context lost')
    }
    const onWebglContextRestored = (): void => {
      console.info('[HLMV] WebGL context restored')
    }

    console.info('[HLMV] Render canvas mounted')
    canvas.addEventListener('webglcontextlost', onWebglContextLost)
    canvas.addEventListener('webglcontextrestored', onWebglContextRestored)

    return () => {
      canvas.removeEventListener('webglcontextlost', onWebglContextLost)
      canvas.removeEventListener('webglcontextrestored', onWebglContextRestored)
    }
  }, [canvas])

  // Parsing the model buffer
  const modelData: ModelData = React.useMemo(() => {
    const startedAt = performance.now()
    console.info('[HLMV] Parsing model', { bytes: props.modelBuffer.byteLength })
    try {
      const ownModel = parseModelCached(props.modelBuffer)
      const parsedModel =
        (props.lobbyAnimation &&
          retargetLobbyAnimation(
            ownModel,
            parseModelCached(props.lobbyAnimation.donorBuffer),
            props.lobbyAnimation.weaponKey
          )) ||
        ownModel
      console.info('[HLMV] Model parsed', {
        milliseconds: Math.round(performance.now() - startedAt),
        sequences: parsedModel.sequences.length,
        textures: parsedModel.textures.length,
        meshes: parsedModel.meshes.flat(2).length
      })
      return parsedModel
    } catch (error) {
      console.error('[HLMV] Model parsing failed', {
        bytes: props.modelBuffer.byteLength,
        milliseconds: Math.round(performance.now() - startedAt),
        error
      })
      throw error
    }
  }, [props.modelBuffer, props.lobbyAnimation?.donorBuffer, props.lobbyAnimation?.weaponKey])

  const animationIndex = React.useMemo(() => {
    if (typeof props.animation === 'number') {
      return Math.max(0, Math.min(Math.floor(props.animation), modelData.sequences.length - 1))
    }

    if (props.animation !== undefined) {
      return resolveAnimationIndex(
        modelData,
        typeof props.animation === 'string' ? [props.animation] : props.animation
      )
    }

    return 0
  }, [modelData, props.animation])

  // Interactive viewmodels share one prepared set across Draw/Idle/Fire/Reload.
  // Other previews retain their existing fixed-sequence behavior.
  const preparedSequences = React.useMemo(
    () =>
      props.animationSequences ?? (props.animation === undefined ? undefined : [animationIndex]),
    [
      props.animationSequences,
      props.animation === undefined,
      props.animationSequences ? undefined : animationIndex
    ]
  )
  const initialSequenceIndex = preparedSequences?.[0] ?? 0

  // Meshes render
  const meshesRenderData = React.useMemo(() => {
    const startedAt = performance.now()
    console.info('[HLMV] Preparing render data')
    try {
      const preparedRenderData = prepareRenderData(
        modelData,
        preparedSequences,
        props.modelRootBoneRotation,
        props.firstPerson
          ? (model, sequence, frame) => calcRotations(model, sequence, frame, 0, true)
          : undefined,
        props.hideHandHelpers && !props.firstPerson
      )
      console.info('[HLMV] Render data prepared', {
        milliseconds: Math.round(performance.now() - startedAt)
      })
      return preparedRenderData
    } catch (error) {
      console.error('[HLMV] Render-data preparation failed', {
        milliseconds: Math.round(performance.now() - startedAt),
        error
      })
      throw error
    }
  }, [
    preparedSequences,
    modelData,
    props.modelRootBoneRotation,
    props.firstPerson,
    props.hideHandHelpers
  ])

  // Textures preparing
  const textures = React.useMemo(() => {
    const startedAt = performance.now()
    console.info('[HLMV] Preparing textures', { textures: modelData.textures.length })
    try {
      const preparedTextures = modelData.textures.map((texture, index) => {
        const override = fullColorPreviewTextures
          .get(props.modelBuffer)
          ?.find((item) => item.texture === index)
        return override
          ? new Uint8ClampedArray(override.rgba)
          : buildTexture(props.modelBuffer, texture)
      })
      console.info('[HLMV] Textures prepared', {
        milliseconds: Math.round(performance.now() - startedAt),
        textures: preparedTextures.length
      })
      return preparedTextures
    } catch (error) {
      console.error('[HLMV] Texture preparation failed', {
        milliseconds: Math.round(performance.now() - startedAt),
        error
      })
      throw error
    }
  }, [modelData, props.modelBuffer])

  // GPU image dimensions may exceed the MDL's UV coordinate dimensions.
  const textureDimensions = React.useMemo(
    () =>
      modelData.textures.map(
        (texture, index) =>
          fullColorPreviewTextures.get(props.modelBuffer)?.find((item) => item.texture === index) ??
          texture
      ),
    [modelData, props.modelBuffer]
  )

  // Generation meshes
  const meshes = React.useMemo(() => {
    const startedAt = performance.now()
    console.info('[HLMV] Creating model meshes')
    try {
      const createdMeshes = createModelMeshes(
        meshesRenderData,
        modelData,
        textures,
        textureDimensions
      )
      console.info('[HLMV] Model meshes created', {
        milliseconds: Math.round(performance.now() - startedAt)
      })
      return createdMeshes
    } catch (error) {
      console.error('[HLMV] Model mesh creation failed', {
        milliseconds: Math.round(performance.now() - startedAt),
        error
      })
      throw error
    }
  }, [meshesRenderData, modelData, textures, textureDimensions])

  // Creating model controller
  const controller: ModelController = React.useMemo(() => {
    console.info('[HLMV] Creating model controller')
    const createdController = createModelController(
      meshes,
      meshesRenderData,
      modelData,
      initialSequenceIndex
    )
    console.info('[HLMV] Model controller created')
    return createdController
  }, [initialSequenceIndex, meshes, meshesRenderData, modelData])

  const hiddenTextures = React.useMemo(
    // Automatic helper cleanup preserves shared face/glow materials, including
    // previews that still carry older whole-texture hiding metadata.
    () => new Set(skinPreviewHiddenTextures(props.hideHandHelpers ? [] : props.hiddenTextures)),
    [props.hiddenTextures, props.hideHandHelpers]
  )
  const visibleMeshes = React.useMemo(
    () =>
      meshes.map((body, bodyIndex) =>
        body.map((submodel, submodelIndex) =>
          submodel.filter((_, meshIndex) =>
            previewMeshVisible(modelData, bodyIndex, submodelIndex, meshIndex, hiddenTextures)
          )
        )
      ),
    [meshes, modelData, hiddenTextures]
  )

  // Mesh container
  const container = React.useMemo(
    () => createContainer(visibleMeshes, props.presentationRotation, props.firstPerson),
    [visibleMeshes, props.presentationRotation, props.firstPerson]
  )

  // Renderer-native static fallback for legacy material/morph pipelines that
  // fail to issue draw calls in modern module-based builds.
  const fallbackContainer = React.useMemo(() => {
    const fallback = new THREE.Group()

    meshesRenderData.forEach((bodyPart, bodyPartIndex) =>
      bodyPart.forEach((subModel, subModelIndex) =>
        subModel.forEach(({ geometryBuffers, uvMap, normalBuffers }, meshIndex) => {
          if (
            !previewMeshVisible(modelData, bodyPartIndex, subModelIndex, meshIndex, hiddenTextures)
          )
            return
          const sourcePosition = geometryBuffers[initialSequenceIndex][0]
          const geometry = new THREE.BufferGeometry()
          geometry.addAttribute(
            'position',
            new THREE.BufferAttribute(new Float32Array(sourcePosition.array), 3)
          )
          geometry.addAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvMap.array), 2))

          const sourceMesh = modelData.meshes[bodyPartIndex][subModelIndex][meshIndex]
          const textureIndex = modelData.skinRef[sourceMesh.skinRef]
          const textureData = textures[textureIndex]
          const textureInfo = modelData.textures[textureIndex]
          const material = createModelMaterial(undefined, textureInfo?.flags)
          if (normalBuffers?.[initialSequenceIndex]?.[0]) {
            const sourceNormal = normalBuffers[initialSequenceIndex][0]
            geometry.addAttribute(
              'normal',
              new THREE.BufferAttribute(new Float32Array(sourceNormal.array), 3)
            )
          } else if ((textureInfo?.flags & NF_CHROME) !== 0) geometry.computeVertexNormals()

          if (textureData && textureInfo) {
            material.map = createTexture(
              textureData,
              textureDimensions[textureIndex].width,
              textureDimensions[textureIndex].height
            )
          }

          const fallbackMesh = new THREE.Mesh(geometry, material)
          // The first Draw frame can be entirely outside the camera. Its bounds
          // cannot cull later animated frames as the weapon moves into view.
          fallbackMesh.frustumCulled = false
          fallbackMesh.userData.geometryBuffers = geometryBuffers
          fallbackMesh.userData.normalBuffers = normalBuffers
          fallback.add(fallbackMesh)
        })
      )
    )

    // GoldSrc renders third-person weapons with EF_BONEMERGE: weapon bones
    // adopt matching player-model bones. Preserve that relationship here.
    if (props.attachedModelBuffer) {
      const attachedModelData = parseModelCached(props.attachedModelBuffer)
      const attachedTextures = attachedModelData.textures.map((texture) =>
        buildTexture(props.attachedModelBuffer!, texture)
      )
      const playerBoneIndices = new Map(
        modelData.bones.map((bone, index) => [bone.name.toLowerCase(), index])
      )
      const rightHandBone = modelData.bones.findIndex((bone) =>
        bone.name.toLowerCase().includes('r hand')
      )
      const companionBoneMap = attachedModelData.bones.map(
        (bone) => playerBoneIndices.get(bone.name.toLowerCase()) ?? rightHandBone
      )
      const playerFrames = Array.from(
        { length: modelData.sequences[animationIndex].numFrames },
        (_, frame) =>
          applyRootBoneRotation(
            calcRotations(modelData, animationIndex, frame),
            props.modelRootBoneRotation
          )
      )

      attachedModelData.meshes.forEach((bodyPart, bodyPartIndex) =>
        bodyPart.forEach((subModel, subModelIndex) =>
          subModel.forEach((sourceMesh, meshIndex) => {
            const textureIndex = attachedModelData.skinRef[sourceMesh.skinRef]
            const textureInfo = attachedModelData.textures[textureIndex]
            const { vertices, uv, indices } = readFacesData(
              attachedModelData.triangles[bodyPartIndex][subModelIndex][meshIndex],
              attachedModelData.vertices[bodyPartIndex][subModelIndex],
              textureInfo ?? { width: 1, height: 1 }
            )
            const mergedBoneBuffer = Uint8Array.from(
              attachedModelData.vertBoneBuffer[bodyPartIndex][subModelIndex],
              (boneIndex) => companionBoneMap[boneIndex] ?? rightHandBone
            )
            const companionRotation = props.attachedModelRotation
              ? new THREE.Matrix4().makeRotationFromEuler(
                  new THREE.Euler(
                    ...props.attachedModelRotation.map((degrees) => THREE.Math.degToRad(degrees))
                  )
                )
              : undefined
            const positionedVertices = companionRotation
              ? new Float32Array(
                  Array.from({ length: vertices.length / 3 }, (_, index) => {
                    const vertex = new THREE.Vector3(
                      vertices[index * 3],
                      vertices[index * 3 + 1],
                      vertices[index * 3 + 2]
                    ).applyMatrix4(companionRotation)
                    return [vertex.x, vertex.y, vertex.z]
                  }).flat()
                )
              : vertices
            const animationFrames = playerFrames.map((boneTransforms) => {
              const skinnedVertices = applyBoneTransforms(
                positionedVertices,
                indices,
                mergedBoneBuffer,
                boneTransforms
              )
              if (
                (props.attachedModelHandRotation || props.attachedModelHandOffset) &&
                rightHandBone >= 0
              ) {
                const handTransform = new THREE.Matrix4().fromArray(
                  boneTransforms[rightHandBone] as unknown as number[]
                )
                const localRotation = new THREE.Matrix4().makeRotationFromEuler(
                  new THREE.Euler(
                    ...(props.attachedModelHandRotation ?? [0, 0, 0]).map((degrees) =>
                      THREE.Math.degToRad(degrees)
                    )
                  )
                )
                const handRotation = handTransform
                  .clone()
                  .multiply(localRotation)
                  .multiply(new THREE.Matrix4().getInverse(handTransform))
                const handOrigin = new THREE.Vector3().setFromMatrixPosition(handTransform)
                const handOffset = props.attachedModelHandOffset
                  ? new THREE.Vector3(...props.attachedModelHandOffset)
                      .applyMatrix4(handTransform)
                      .sub(handOrigin)
                  : new THREE.Vector3()

                for (let index = 0; index < skinnedVertices.length; index += 3) {
                  const vertex = new THREE.Vector3(
                    skinnedVertices[index],
                    skinnedVertices[index + 1],
                    skinnedVertices[index + 2]
                  ).applyMatrix4(handRotation)
                  skinnedVertices[index] = vertex.x + handOffset.x
                  skinnedVertices[index + 1] = vertex.y + handOffset.y
                  skinnedVertices[index + 2] = vertex.z + handOffset.z
                }
              }

              return new THREE.BufferAttribute(skinnedVertices, 3)
            })
            const geometry = new THREE.BufferGeometry()
            geometry.addAttribute(
              'position',
              animationFrames[0] ?? new THREE.BufferAttribute(positionedVertices, 3)
            )
            geometry.addAttribute('uv', new THREE.BufferAttribute(uv, 2))
            const material = createModelMaterial(undefined, textureInfo?.flags)
            if ((textureInfo?.flags & NF_CHROME) !== 0) geometry.computeVertexNormals()

            if (attachedTextures[textureIndex] && textureInfo) {
              material.map = createTexture(
                attachedTextures[textureIndex],
                textureInfo.width,
                textureInfo.height
              )
            }

            const mesh = new THREE.Mesh(geometry, material)
            mesh.userData.animationFrames = animationFrames
            fallback.add(mesh)
          })
        )
      )
    }

    fallback.rotation.copy(container.rotation)
    fallback.updateMatrixWorld(true)

    // Frame against the active sequence, not the legacy container's bind pose.
    // A fixed-sequence preview may deliberately skip decoding that bind pose.
    const unpositionedBounds = new THREE.Box3().setFromObject(fallback)
    fallback.position.y = props.firstPerson
      ? 0
      : (unpositionedBounds.min.y - unpositionedBounds.max.y) / 2
    fallback.updateMatrixWorld(true)

    const renderedBounds = new THREE.Box3().setFromObject(fallback)
    fallback.userData.modelBounds = {
      min: renderedBounds.min.toArray(),
      max: renderedBounds.max.toArray()
    }

    return fallback
  }, [
    initialSequenceIndex,
    hiddenTextures,
    props.firstPerson,
    container,
    meshesRenderData,
    modelData,
    props.modelRootBoneRotation,
    props.attachedModelBuffer,
    props.attachedModelHandOffset,
    props.attachedModelHandRotation,
    props.attachedModelRotation,
    textures,
    textureDimensions
  ])

  const fallbackAnimationTime = React.useRef(0)
  const animationEnded = React.useRef(false)
  React.useLayoutEffect(() => {
    fallbackAnimationTime.current = 0
    animationEnded.current = false
    // Geometry preparation may take longer than a slash or Draw. Its elapsed
    // time must never consume the new animation before the first visible frame.
    timer.getDelta()
  }, [animationIndex, props.animationRestart, fallbackContainer])

  const usesFixedSequenceFallback = props.animation !== undefined

  // Updating scene objects
  React.useEffect(() => {
    if (scene) {
      if (!usesFixedSequenceFallback) {
        scene.add(container)
      }
      scene.add(fallbackContainer)
      scene.add(...lights)

      return () => {
        if (!usesFixedSequenceFallback) {
          scene.remove(container)
        }
        scene.remove(fallbackContainer)
        scene.remove(...lights)
      }
    }
    return undefined
  }, [container, fallbackContainer, scene, lights, usesFixedSequenceFallback])

  // Update model data
  React.useEffect(() => props.setModelData(modelData), [modelData])

  // Update controller
  React.useEffect(() => props.setModelController(controller), [controller])

  // GoldSrc models have widely varying coordinate systems and scale. Frame the
  // actual geometry instead of relying on a fixed camera distance.
  React.useEffect(() => {
    const framedObject = usesFixedSequenceFallback ? fallbackContainer : container
    framedObject.updateMatrixWorld(true)

    const savedBounds = framedObject.userData.modelBounds as
      { min: number[]; max: number[] } | undefined
    const bounds = savedBounds
      ? new THREE.Box3(
          new THREE.Vector3(savedBounds.min[0], savedBounds.min[1], savedBounds.min[2]),
          new THREE.Vector3(savedBounds.max[0], savedBounds.max[1], savedBounds.max[2])
        )
      : new THREE.Box3().setFromObject(framedObject)
    const center = bounds.getCenter(new THREE.Vector3())
    const size = bounds.getSize(new THREE.Vector3())
    const radius = size.length() / 2
    if (props.camera?.focusHeight !== undefined)
      center.y = bounds.min.y + size.y * props.camera.focusHeight

    if (!Number.isFinite(radius) || radius <= 0) {
      console.warn('[HLMV] Cannot frame model: geometry bounds are empty', {
        min: bounds.min.toArray(),
        max: bounds.max.toArray(),
        size: size.toArray()
      })
      return
    }

    if (props.camera?.fov !== undefined) {
      camera.fov = props.camera.fov
    }

    const fieldOfViewRadians = THREE.Math.degToRad(camera.fov)
    const focusBone = props.camera?.focusBone
    const focusBoneIndex = focusBone
      ? modelData.bones.findIndex((bone) => bone.name.toLowerCase().includes(focusBone.name))
      : -1
    const focusTransform =
      focusBoneIndex >= 0 && modelData.sequences[animationIndex]?.numFrames > 0
        ? calcRotations(modelData, animationIndex, 0)[focusBoneIndex]
        : undefined
    if (focusBone && focusTransform) {
      const bone = new THREE.Vector3(
        focusTransform[12],
        focusTransform[13],
        focusTransform[14]
      ).applyMatrix4(framedObject.matrixWorld)
      center.x = bone.x
      center.y = bone.y - focusBone.below
    }
    const distance =
      focusBone && focusTransform
        ? focusBone.viewHeight / 2 / Math.tan(fieldOfViewRadians / 2)
        : (radius / Math.tan(fieldOfViewRadians / 2)) * (props.camera?.distanceMultiplier ?? 1.35)

    camera.near = props.camera?.near ?? Math.max(distance / 1_000, 0.01)
    camera.far = props.camera?.far ?? Math.max(distance * 10, 1_000)

    const target = props.camera?.target ? new THREE.Vector3(...props.camera.target) : center
    const direction = props.camera?.direction
      ? new THREE.Vector3(...props.camera.direction).normalize()
      : new THREE.Vector3(0, 0, 1)
    const position = props.camera?.position
      ? new THREE.Vector3(...props.camera.position)
      : center.clone().add(direction.multiplyScalar(distance))

    camera.position.copy(position)
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    orbitDistance.current = camera.position.distanceTo(target)

    if (orbitControls) {
      orbitControls.target.copy(target)
      orbitControls.update()
      if (props.orbitAngleLimit !== undefined) {
        const initialAzimuth = orbitControls.getAzimuthalAngle()
        orbitControls.minAzimuthAngle = Math.max(-Math.PI, initialAzimuth - props.orbitAngleLimit)
        orbitControls.maxAzimuthAngle = Math.min(Math.PI, initialAzimuth + props.orbitAngleLimit)
      }
    }

    console.info('[HLMV] Model framed in camera', {
      min: bounds.min.toArray(),
      max: bounds.max.toArray(),
      center: center.toArray(),
      target: target.toArray(),
      size: size.toArray(),
      radius: Math.round(radius * 100) / 100,
      distance: Math.round(distance * 100) / 100,
      cameraPosition: camera.position.toArray()
    })
  }, [
    camera,
    container,
    fallbackContainer,
    orbitControls,
    props.camera,
    props.orbitAngleLimit,
    usesFixedSequenceFallback,
    modelData,
    animationIndex
  ])

  const muzzleSprite = React.useMemo(
    () => (props.muzzleFlash ? createMuzzleFlash(props.muzzleFlash) : null),
    [props.muzzleFlash]
  )
  React.useEffect(() => {
    if (!muzzleSprite) return
    scene.add(muzzleSprite)
    return () => {
      scene.remove(muzzleSprite)
      muzzleSprite.material.map?.dispose()
      muzzleSprite.material.dispose()
    }
  }, [scene, muzzleSprite])

  const muzzleFrames = React.useMemo(() => {
    const attachment = modelData.attachments[0]
    const sequence = modelData.sequences[animationIndex]
    if ((!props.onMuzzlePosition && !props.muzzleFlash) || !attachment || !sequence) return []
    return Array.from({ length: sequence.numFrames }, (_, frame) => {
      const bone = applyRootBoneRotation(
        calcRotations(modelData, animationIndex, frame, 0, props.firstPerson),
        props.modelRootBoneRotation
      )[attachment.bone]
      return bone
        ? new THREE.Vector3(...attachment.org).applyMatrix4(
            new THREE.Matrix4().fromArray(Array.from(bone))
          )
        : null
    })
  }, [
    modelData,
    animationIndex,
    Boolean(props.onMuzzlePosition),
    Boolean(props.muzzleFlash),
    props.firstPerson,
    props.modelRootBoneRotation
  ])

  // Updating animation frame
  useAnimationFrame(() => {
    const startedAt = performance.now()
    const canRender =
      !props.maxFrameRate ||
      props.maxFrameRate <= 0 ||
      startedAt - lastRenderAt.current >= 1000 / props.maxFrameRate

    if (orbitControls) {
      orbitControls.update()
      if (props.lockCameraDistance && orbitDistance.current) {
        const offset = camera.position.clone().sub(orbitControls.target)
        if (offset.lengthSq() > 0) {
          camera.position.copy(
            orbitControls.target.clone().add(offset.setLength(orbitDistance.current))
          )
        }
      }
    }

    const delta = timer.getDelta()
    if (!usesFixedSequenceFallback && !props.freezeAnimation) {
      controller.update(delta)
    }

    // The fallback uses regular BufferGeometry instead of the legacy morph
    // material pipeline. Advance its precomputed GoldSrc animation frames here.
    const activeSequence = modelData.sequences[animationIndex]
    if (activeSequence?.numFrames > 0 && activeSequence.fps > 0) {
      if (!props.freezeAnimation) fallbackAnimationTime.current += delta
      if (canRender) {
        const frame = props.playOnce
          ? Math.min(
              Math.floor(fallbackAnimationTime.current * activeSequence.fps),
              activeSequence.numFrames - 1
            )
          : Math.floor(fallbackAnimationTime.current * activeSequence.fps) %
            activeSequence.numFrames

        fallbackContainer.traverse((child) => {
          if (!(child as THREE.Mesh).isMesh) return
          const mesh = child as THREE.Mesh
          const frames = (mesh.userData.animationFrames ??
            mesh.userData.geometryBuffers?.[animationIndex]) as THREE.BufferAttribute[] | undefined
          const sourcePosition = frames?.[frame]
          const position = (mesh.geometry as THREE.BufferGeometry).getAttribute(
            'position'
          ) as THREE.BufferAttribute

          if (sourcePosition && position) {
            ;(position.array as Float32Array).set(sourcePosition.array)
            position.needsUpdate = true
            const sourceNormal = mesh.userData.normalBuffers?.[animationIndex]?.[frame]
            const normal = (mesh.geometry as THREE.BufferGeometry).getAttribute('normal') as
              THREE.BufferAttribute | undefined
            if (sourceNormal && normal) {
              ;(normal.array as Float32Array).set(sourceNormal.array)
              normal.needsUpdate = true
            }
          }
        })
      }
    }

    if (renderer && canRender) {
      lastRenderAt.current = startedAt
      if (props.onMuzzlePosition || props.muzzleFlash) {
        const sequence = modelData.sequences[animationIndex]
        const frame = sequence ? Math.floor(fallbackAnimationTime.current * sequence.fps) : 0
        const index = props.playOnce
          ? Math.min(frame, muzzleFrames.length - 1)
          : frame % muzzleFrames.length
        const position = muzzleFrames[index]?.clone()
        if (position) position.applyMatrix4(fallbackContainer.matrixWorld)
        if (muzzleSprite && props.muzzleFlash) {
          updateMuzzleFlash(
            muzzleSprite,
            props.muzzleFlash,
            position ?? undefined,
            camera,
            canvas?.clientHeight ?? 0
          )
        }
        if (position) {
          position.project(camera)
          props.onMuzzlePosition?.(
            (position.x + 1) / 2,
            (1 - position.y) / 2,
            position.z >= -1 && position.z <= 1
          )
        } else props.onMuzzlePosition?.(0, 0, false)
      }
      renderer.render(scene, camera)

      if (!hasRenderedFirstFrame.current) {
        hasRenderedFirstFrame.current = true
        if (canvas) props.onFirstFrame?.(canvas)
        console.info('[HLMV] First WebGL frame rendered', {
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          points: renderer.info.render.points,
          lines: renderer.info.render.lines
        })
      }
    }

    if (
      renderer &&
      props.playOnce &&
      !animationEnded.current &&
      activeSequence?.fps > 0 &&
      fallbackAnimationTime.current >= activeSequence.numFrames / activeSequence.fps
    ) {
      animationEnded.current = true
      props.onAnimationEnd?.()
    }

    const frameMilliseconds = performance.now() - startedAt
    const now = performance.now()
    if (frameMilliseconds > 32 && now - lastSlowFrameLogAt.current > 2000) {
      lastSlowFrameLogAt.current = now
      console.warn('[HLMV] Slow render frame', {
        milliseconds: Math.round(frameMilliseconds),
        hasRenderer: Boolean(renderer),
        hasOrbitControls: Boolean(orbitControls)
      })
    }
  })

  return (
    <div ref={setViewport} className={props.className}>
      <WindowSizeSensor
        target={viewport}
        onChange={(size) => {
          camera.aspect = size.width / size.height
          camera.updateProjectionMatrix()

          if (renderer) {
            renderer.setSize(size.width, size.height)
          }
        }}
      >
        {(state) => (
          <canvas
            ref={canvasRef}
            style={{
              width: state.width + 'px',
              height: state.height + 'px'
            }}
          />
        )}
      </WindowSizeSensor>
    </div>
  )
}
