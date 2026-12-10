import { useEffect, useState, type JSX, type ReactNode } from 'react'
import { findLobbyAnimationDonor } from '../../../features/party/lobby-animation-donor'
import { twMerge } from 'tailwind-merge'
import { Renderer, type ModelViewerCamera } from './Renderer'
import { parseModelCached } from '../lib/modelDataParser'
import type { MuzzleFlashSource } from '../lib/muzzle-flash'

type ModelViewerProps = {
  /** Model bytes obtained through a narrow, authenticated API. */
  /** Hide recognized hand-reference cuboids only in standalone weapon previews. */
  hideHandHelpers?: boolean
  hiddenTextures?: readonly string[]
  modelBuffer?: ArrayBuffer
  /** Stable identity for a model buffer, used when changing previews. */
  modelKey?: string
  /** Changes whenever the backing source of an otherwise identical path changes. */
  sourceRevision?: string | number
  /** A renderer-accessible HTTP(S) or imported asset URL. */
  modelUrl?: string
  /** An MDL path relative to Counter-Strike's models directory. */
  modelPath?: string
  /** Rotation of the primary model skeleton around its root bone. */
  modelRootBoneRotation?: readonly [number, number, number]
  /** A companion MDL rendered in the same scene, such as a player-held weapon. */
  attachedModelPath?: string
  /** Borrows the idle sequence of a bundled lobby model whose rig matches. */
  lobbyAnimation?: { weaponKey: string; preferredModelPath?: string }
  /** Local rotation for a companion MDL before it is merged into player bones. */
  attachedModelRotation?: readonly [number, number, number]
  /** Extra rotation around the animated right-hand bone after bone merging. */
  attachedModelHandRotation?: readonly [number, number, number]
  /** Hand-local XYZ delta applied to a companion model after bone merging. */
  attachedModelHandOffset?: readonly [number, number, number]
  camera?: ModelViewerCamera
  cameraLocked?: boolean
  /** Sequence label, ordered fallback labels, or zero-based sequence index. */
  animation?: string | number | readonly string[]
  /** Hold the selected sequence at its first frame while retaining orbit controls. */
  onMuzzlePosition?: (x: number, y: number, visible: boolean) => void
  muzzleFlash?: MuzzleFlashSource
  firstPerson?: boolean
  /** Prepare interactive sequences together so changing actions does not rebuild geometry. */
  animationSequences?: readonly number[]
  animationRestart?: number
  playOnce?: boolean
  onAnimationEnd?: () => void
  freezeAnimation?: boolean
  /** Caps canvas rendering while keeping the animation time in sync. */
  maxFrameRate?: number
  /** Rotation in degrees that affects only this model's initial presentation. */
  presentationRotation?: readonly [number, number, number]
  /** Turns off dolly/scroll zoom while retaining the viewer's normal drag controls. */
  disableZoom?: boolean
  /** Keeps a preview's orbit radius fixed while dragging. */
  lockCameraDistance?: boolean
  /** Limits horizontal orbit around the initial face; use for constrained previews. */
  orbitAngleLimit?: number
  /** Multiplier for drag rotation speed. */
  rotateSpeed?: number
  /** Content shown when the requested model cannot be loaded. */
  fallback?: ReactNode
  /** Called immediately after the first successful WebGL frame. */
  onFirstFrame?: (canvas: HTMLCanvasElement) => void
  onLoadError?: (error: unknown) => void
  className?: string
}

/**
 * Displays a GoldSrc MDL from a renderer-accessible URL on a transparent canvas.
 * Use an imported asset URL or an HTTPS URL; filesystem paths must stay in the
 * Electron main process and be exposed through a narrow preload API first.
 */
export function ModelViewer({
  hideHandHelpers = false,
  hiddenTextures,
  modelBuffer,
  modelKey,
  sourceRevision,
  modelUrl,
  modelPath,
  modelRootBoneRotation,
  attachedModelPath,
  lobbyAnimation,
  attachedModelRotation,
  attachedModelHandRotation,
  attachedModelHandOffset,
  camera,
  cameraLocked = false,
  animation,
  firstPerson = false,
  onMuzzlePosition,
  muzzleFlash,
  animationSequences,
  animationRestart = 0,
  playOnce = false,
  onAnimationEnd,
  freezeAnimation = false,
  maxFrameRate,
  presentationRotation,
  disableZoom = false,
  lockCameraDistance = false,
  orbitAngleLimit,
  rotateSpeed,
  fallback,
  onFirstFrame,
  onLoadError,
  className
}: ModelViewerProps): JSX.Element {
  const revision = sourceRevision === undefined ? '' : `@${sourceRevision}`
  const sourceKey = modelBuffer
    ? `buffer:${modelKey ?? 'default'}${revision}`
    : modelPath
      ? `path:${modelPath}${revision}`
      : `url:${modelUrl ?? ''}${revision}`
  const [loadedModel, setLoadedModel] = useState<{
    sourceKey: string
    buffer: ArrayBuffer
  } | null>(null)
  const [failedSource, setFailedSource] = useState<string | null>(null)
  const [attachedModel, setAttachedModel] = useState<{
    sourceKey: string
    buffer: ArrayBuffer
  } | null>(null)
  const [failedAttachment, setFailedAttachment] = useState<string | null>(null)
  const attachedSourceKey = attachedModelPath ? `path:${attachedModelPath}${revision}` : ''
  const loadedBuffer = loadedModel?.sourceKey === sourceKey ? loadedModel.buffer : null
  const donorWeaponKey = lobbyAnimation?.weaponKey
  const preferredDonorPath = lobbyAnimation?.preferredModelPath
  const [donor, setDonor] = useState<{
    model: ArrayBuffer
    buffer: ArrayBuffer | null
  } | null>(null)

  useEffect(() => {
    if (!loadedBuffer || !donorWeaponKey) return
    let cancelled = false
    void findLobbyAnimationDonor(loadedBuffer, donorWeaponKey, preferredDonorPath)
      .catch((error: unknown) => {
        // Without a donor the model keeps its own sequences.
        console.warn('[HLMV] ModelViewer lobby animation unavailable', { error })
        return null
      })
      .then((buffer) => {
        if (!cancelled) setDonor({ model: loadedBuffer, buffer })
      })
    return () => {
      cancelled = true
    }
  }, [loadedBuffer, donorWeaponKey, preferredDonorPath])
  const donorReady = !donorWeaponKey || donor?.model === loadedBuffer
  const donorBuffer = donorWeaponKey && donor?.model === loadedBuffer ? donor.buffer : null
  const rendererLobbyAnimation =
    donorBuffer && donorWeaponKey ? { donorBuffer, weaponKey: donorWeaponKey } : undefined

  useEffect(() => {
    const abortController = new AbortController()
    const requestedSourceKey = sourceKey

    const modelRequest = modelBuffer
      ? Promise.resolve(modelBuffer)
      : modelPath
        ? window.api.models.read(modelPath)
        : modelUrl
          ? fetch(modelUrl, { signal: abortController.signal }).then((response) => {
              if (!response.ok) {
                throw new Error(`Could not load model (${response.status})`)
              }

              return response.arrayBuffer()
            })
          : Promise.reject(new Error('ModelViewer requires modelUrl or modelPath'))

    void modelRequest
      .then((buffer) => {
        if (abortController.signal.aborted) return
        // Parse inside the load promise so unsupported local/custom models use
        // the preview fallback instead of reaching the screen error boundary.
        parseModelCached(buffer)
        setLoadedModel({ sourceKey: requestedSourceKey, buffer })
        setFailedSource(null)
      })
      .catch((error: unknown) => {
        if (abortController.signal.aborted) {
          return
        }

        console.error('[HLMV] ModelViewer model load failed', { modelUrl, modelPath, error })
        setFailedSource(requestedSourceKey)
        onLoadError?.(error)
      })

    return () => abortController.abort()
  }, [modelBuffer, modelPath, modelUrl, onLoadError, sourceKey])

  useEffect(() => {
    if (!attachedModelPath) {
      return
    }

    const requestedSourceKey = attachedSourceKey
    let cancelled = false

    void window.api.models
      .read(attachedModelPath)
      .then((buffer) => {
        if (cancelled) return
        parseModelCached(buffer)
        setAttachedModel({ sourceKey: requestedSourceKey, buffer })
        setFailedAttachment(null)
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setAttachedModel(null)
          setFailedAttachment(requestedSourceKey)
          console.warn('[HLMV] ModelViewer companion model load failed', {
            modelPath: attachedModelPath,
            error
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [attachedModelPath, attachedSourceKey])

  return (
    <div className={twMerge('relative h-full w-full overflow-hidden', className)}>
      {failedSource !== sourceKey &&
        loadedModel?.sourceKey === sourceKey &&
        donorReady &&
        (!attachedSourceKey ||
          attachedModel?.sourceKey === attachedSourceKey ||
          failedAttachment === attachedSourceKey) && (
          <Renderer
            hideHandHelpers={hideHandHelpers}
            hiddenTextures={hiddenTextures}
            modelBuffer={loadedModel.buffer}
            modelRootBoneRotation={modelRootBoneRotation}
            attachedModelBuffer={
              attachedModel?.sourceKey === attachedSourceKey ? attachedModel.buffer : undefined
            }
            attachedModelRotation={attachedModelRotation}
            lobbyAnimation={rendererLobbyAnimation}
            attachedModelHandRotation={attachedModelHandRotation}
            attachedModelHandOffset={attachedModelHandOffset}
            camera={camera}
            cameraLocked={cameraLocked}
            animation={animation}
            firstPerson={firstPerson}
            onMuzzlePosition={onMuzzlePosition}
            muzzleFlash={muzzleFlash}
            animationSequences={animationSequences}
            animationRestart={animationRestart}
            playOnce={playOnce}
            onAnimationEnd={onAnimationEnd}
            freezeAnimation={freezeAnimation}
            maxFrameRate={maxFrameRate}
            presentationRotation={presentationRotation}
            disableZoom={disableZoom}
            lockCameraDistance={lockCameraDistance}
            orbitAngleLimit={orbitAngleLimit}
            rotateSpeed={rotateSpeed}
            onFirstFrame={onFirstFrame}
            className="h-full w-full"
            setModelController={() => undefined}
            setModelData={() => undefined}
          />
        )}
      {failedSource !== sourceKey && loadedModel?.sourceKey !== sourceKey && (
        <div
          className="absolute inset-0 flex items-center justify-center"
          role="status"
          aria-label="Loading model"
        >
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-sky-400" />
        </div>
      )}
      {failedSource === sourceKey && fallback && (
        <div className="absolute inset-0 flex items-center justify-center">{fallback}</div>
      )}
    </div>
  )
}
