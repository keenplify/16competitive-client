/**
 * Spotlight border for clickable controls with a background or ghost padding, after
 * https://motion-primitives.com/docs/spotlight. One delegated listener serves the whole
 * app, so raw buttons, portals and dialogs get it without wrappers. The ring itself is a
 * pseudo-element styled in assets/button-spotlight.css and never affects layout.
 * Text fields cannot hold a pseudo-element, so their light is painted into their own
 * border and turns into the focus border colour when they are focused.
 * The VGUI theme keeps its own bevelled buttons and never shows the spotlight.
 */
const CONTROLS =
  'button, a[href], summary, [data-ui-button], [role="button"], [role="tab"], [role="menuitem"], [role="option"]'
const FIELDS =
  'input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="file"]), select, textarea'
/** Custom dropdowns carry this class on the box that draws their border. */
const SELECT_CONTROL = '.select-control'
/** Window chrome that is a button only for accessibility, not a visible push button. */
const EXCLUDED = '.vgui-window-handle'
const FADE_MS = 200

const pendingRemoval = new WeakMap<HTMLElement, number>()

function isTransparent(color: string): boolean {
  return color === 'transparent' || /[,/]\s*0(?:\.0+)?%?\s*\)$/.test(color)
}

function hasPseudo(element: HTMLElement, pseudo: '::before' | '::after'): boolean {
  const { content, display } = getComputedStyle(element, pseudo)
  return content !== 'none' && content !== 'normal' && display !== 'none'
}

/** No surface or border until hovered; the hover fill may already be painted by now. */
function isGhost(element: HTMLElement, style: CSSStyleDeclaration): boolean {
  if (style.borderStyle !== 'none' && !isTransparent(style.borderBottomColor)) {
    if (parseFloat(style.borderBottomWidth) > 0) return false
  }
  if (style.backgroundImage !== 'none') return false
  if (isTransparent(style.backgroundColor)) return true
  const classes = [...element.classList]
  return (
    classes.some((name) => name.startsWith('hover:bg-')) &&
    !classes.some((name) => name.startsWith('bg-') && name !== 'bg-transparent')
  )
}

/** Room around the content separates a ghost button from a plain text link. */
function hasRoom(element: HTMLElement, style: CSSStyleDeclaration): boolean {
  if (Math.min(parseFloat(style.paddingLeft), parseFloat(style.paddingRight)) >= 4) return true
  const iconOnly = !element.textContent?.trim()
  return iconOnly && element.offsetWidth >= 28 && element.offsetHeight >= 28
}

/** Rounded corners, except on a side that touches a neighbour, as in a joined tab pair. */
function ghostRadius(element: HTMLElement): string {
  const own = element.getBoundingClientRect()
  let [left, right, top, bottom] = [false, false, false, false]
  for (const sibling of [element.previousElementSibling, element.nextElementSibling]) {
    if (!sibling) continue
    const other = sibling.getBoundingClientRect()
    if (other.width === 0 || other.height === 0) continue
    const sameRow = other.top < own.bottom - 1 && other.bottom > own.top + 1
    const sameColumn = other.left < own.right - 1 && other.right > own.left + 1
    left ||= sameRow && Math.abs(other.right - own.left) <= 1
    right ||= sameRow && Math.abs(other.left - own.right) <= 1
    top ||= sameColumn && Math.abs(other.bottom - own.top) <= 1
    bottom ||= sameColumn && Math.abs(other.top - own.bottom) <= 1
  }
  return [top || left, top || right, bottom || right, bottom || left]
    .map((square) => (square ? '0px' : '6px'))
    .join(' ')
}

function show(element: HTMLElement): boolean {
  const removal = pendingRemoval.get(element)
  if (removal !== undefined) {
    window.clearTimeout(removal)
    pendingRemoval.delete(element)
    element.dataset.spotlightState = 'on'
    return true
  }
  const style = getComputedStyle(element)
  const ghost = isGhost(element, style)
  const bare = isTransparent(style.backgroundColor) && style.backgroundImage === 'none'
  if (bare && !hasRoom(element, style)) return false

  const before = hasPseudo(element, '::before')
  const after = hasPseudo(element, '::after')
  if (before && after) return false
  if (style.position === 'static') {
    // A stretched link's pseudo-element is positioned against an outer card.
    if (before || after) return false
    element.dataset.spotlightStatic = ''
  }
  // Cover the control's own border, unless overflow clipping would hide the ring there.
  const inset =
    style.overflowX === 'visible' && style.overflowY === 'visible'
      ? [
          style.borderTopWidth,
          style.borderRightWidth,
          style.borderBottomWidth,
          style.borderLeftWidth
        ]
          .map((width) => `-${width}`)
          .join(' ')
      : '0px'
  if (ghost) {
    element.dataset.spotlightGhost = ''
    element.style.setProperty('--spotlight-radius', ghostRadius(element))
  }
  element.style.setProperty('--spotlight-inset', inset)
  element.dataset.spotlight = before ? 'after' : 'before'
  element.dataset.spotlightState = 'on'
  return true
}

function hasBorder(element: HTMLElement): boolean {
  const style = getComputedStyle(element)
  return [
    style.borderTopWidth,
    style.borderRightWidth,
    style.borderBottomWidth,
    style.borderLeftWidth
  ].every((width) => parseFloat(width) > 0)
}

/** The box that draws the field's border: the field itself or the wrapper around it. */
function fieldBox(target: Element): HTMLElement | null {
  const field = target.closest<HTMLElement>(SELECT_CONTROL) ?? target.closest<HTMLElement>(FIELDS)
  if (!field || field.matches(':disabled, [aria-disabled="true"]')) return null
  const box = [field, field.parentElement].find((element) => element && hasBorder(element))
  // A focused field already shows its own border colour.
  return box && !box.matches(':focus-within') ? box : null
}

/** The CSS keeps border-color out of its transitions, so this is always the final colour. */
function readOwnBorderColor(element: HTMLElement): void {
  element.style.setProperty('--spotlight-rest', getComputedStyle(element).borderTopColor)
}

function showField(element: HTMLElement): void {
  window.clearTimeout(pendingRemoval.get(element))
  pendingRemoval.delete(element)
  readOwnBorderColor(element)
  element.dataset.spotlightField = ''
  element.dataset.spotlightState = 'on'
}

function hide(element: HTMLElement): void {
  if ('spotlightField' in element.dataset) readOwnBorderColor(element)
  element.dataset.spotlightState = 'off'
  pendingRemoval.set(
    element,
    window.setTimeout(() => {
      pendingRemoval.delete(element)
      delete element.dataset.spotlight
      delete element.dataset.spotlightState
      delete element.dataset.spotlightStatic
      delete element.dataset.spotlightGhost
      delete element.dataset.spotlightField
      for (const name of [
        '--spotlight-inset',
        '--spotlight-radius',
        '--spotlight-rest',
        '--spotlight-x',
        '--spotlight-y'
      ])
        element.style.removeProperty(name)
    }, FADE_MS)
  )
}

export function installButtonSpotlight(): void {
  let active: HTMLElement | null = null
  let frame = 0
  let latest: PointerEvent | null = null

  const clear = (): void => {
    if (active) hide(active)
    active = null
  }
  const update = (): void => {
    frame = 0
    if (!latest) return
    const { target, clientX, clientY } = latest
    const vgui = document.documentElement.dataset.launcherTheme === 'vgui2'
    const control =
      !vgui && target instanceof Element ? target.closest<HTMLElement>(CONTROLS) : null
    const button =
      control instanceof HTMLElement &&
      !control.matches(SELECT_CONTROL) &&
      !control.matches(`${EXCLUDED}, :disabled, [aria-disabled="true"]`)
        ? control
        : null
    const field = !vgui && !button && target instanceof Element ? fieldBox(target) : null
    const usable = button ?? field
    if (active !== usable) clear()
    if (!usable) return
    const { left, top } = usable.getBoundingClientRect()
    const x = `${clientX - left}px`
    const y = `${clientY - top}px`
    if (!active) {
      if (field) showField(field)
      else if (!show(usable)) return
      active = usable
    }
    usable.style.setProperty('--spotlight-x', x)
    usable.style.setProperty('--spotlight-y', y)
  }

  document.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return
      latest = event
      if (!frame) frame = window.requestAnimationFrame(update)
    },
    { passive: true, capture: true }
  )
  // The light becomes the field's focus border instead of following the pointer.
  // Wait a frame: custom dropdowns only render their focus colour after this event.
  document.addEventListener('focusin', () => {
    window.requestAnimationFrame(() => {
      if (active && 'spotlightField' in active.dataset && active.matches(':focus-within')) clear()
    })
  })
  const leave = (): void => {
    latest = null
    clear()
  }
  document.documentElement.addEventListener('pointerleave', leave)
  window.addEventListener('blur', leave)
}
