import { useEffect, useState, type RefObject } from 'react'

/** How long the full-screen controls stay after the last movement. */
const HIDE_AFTER_MS = 2500

/** Keys that move the free camera; flying around does not call the controls up. */
const FLIGHT_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'ShiftLeft',
  'ShiftRight'
])

/**
 * Whether controls laid over a full-screen picture show, as in a web video
 * player: any pointer movement or key brings them up, and they leave again
 * after a short rest unless the pointer is on them.
 */
export function useIdleControls(active: boolean, controls: RefObject<HTMLElement | null>): boolean {
  const [awake, setAwake] = useState(true)
  useEffect(() => {
    if (!active) return
    let timer = 0
    let x = -1
    let y = -1
    // A finger leaves the last control it tapped hovered until it taps elsewhere.
    let touch = false
    const wake = (): void => {
      setAwake(true)
      window.clearTimeout(timer)
      timer = window.setTimeout(rest, HIDE_AFTER_MS)
    }
    const rest = (): void => {
      if (!touch && controls.current?.matches(':hover')) wake()
      else setAwake(false)
    }
    const move = (event: PointerEvent): void => {
      // While the free camera holds the mouse, moving it only looks around.
      if (document.pointerLockElement) return
      touch = event.pointerType === 'touch'
      // The browser also reports a move when only the cursor's look changed.
      if (event.clientX === x && event.clientY === y) return
      x = event.clientX
      y = event.clientY
      wake()
    }
    const press = (event: PointerEvent): void => {
      touch = event.pointerType === 'touch'
      if (!document.pointerLockElement) wake()
    }
    const key = (event: KeyboardEvent): void => {
      if (!FLIGHT_KEYS.has(event.code)) wake()
    }
    wake()
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('keydown', key, true)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('keydown', key, true)
    }
  }, [active, controls])
  return !active || awake
}
