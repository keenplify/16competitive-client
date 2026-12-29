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
/**
 * Offsets probed around the pointer to find neighbours the light reaches. Hit testing a
 * few points skips covered, clipped and inert controls, and its cost does not grow with
 * the page. The light itself ends 72px out.
 */
const REACH = [18, 38, 58].flatMap((radius) =>
  Array.from({ length: 12 }, (_, step) => {
    const angle = (step * Math.PI) / 6
    return [Math.cos(angle) * radius, Math.sin(angle) * radius] as const
  })
)

type Strength = 'on' | 'near'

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

function show(element: HTMLElement, strength: Strength): boolean {
  const removal = pendingRemoval.get(element)
  if (removal !== undefined) {
    window.clearTimeout(removal)
    pendingRemoval.delete(element)
    element.dataset.spotlightState = strength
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
  if (ghost) element.dataset.spotlightGhost = ''
  element.style.setProperty('--spotlight-inset', inset)
  element.dataset.spotlight = before ? 'after' : 'before'
  element.dataset.spotlightState = strength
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

function showField(element: HTMLElement, strength: Strength): void {
  window.clearTimeout(pendingRemoval.get(element))
  pendingRemoval.delete(element)
  readOwnBorderColor(element)
  element.dataset.spotlightField = ''
  element.dataset.spotlightState = strength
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
        '--spotlight-rest',
        '--spotlight-x',
        '--spotlight-y'
      ])
        element.style.removeProperty(name)
    }, FADE_MS)
  )
}

/** The button or field box at an element, if it can carry the light. */
function controlAt(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null
  const button = target.closest<HTMLElement>(CONTROLS)
  if (!button || button.matches(SELECT_CONTROL)) return fieldBox(target)
  return button instanceof HTMLElement &&
    !button.matches(`${EXCLUDED}, :disabled, [aria-disabled="true"]`)
    ? button
    : null
}

export function installButtonSpotlight(): void {
  const lit = new Map<HTMLElement, Strength>()
  let frame = 0
  let latest: PointerEvent | null = null

  const turnOff = (element: HTMLElement): void => {
    lit.delete(element)
    hide(element)
  }
  const clear = (): void => {
    for (const element of [...lit.keys()]) turnOff(element)
  }
  const update = (): void => {
    frame = 0
    if (!latest) return
    if (document.documentElement.dataset.launcherTheme === 'vgui2') {
      clear()
      return
    }
    const { target, clientX, clientY } = latest
    const reached = new Map<HTMLElement, Strength>()
    for (const [x, y] of REACH) {
      const neighbour = controlAt(document.elementFromPoint(clientX + x, clientY + y))
      if (neighbour) reached.set(neighbour, 'near')
    }
    const hovered = controlAt(target)
    if (hovered) reached.set(hovered, 'on')

    for (const element of [...lit.keys()]) if (!reached.has(element)) turnOff(element)
    // Read every position before writing any style.
    const positions = [...reached].map(
      ([element, strength]) => [element, strength, element.getBoundingClientRect()] as const
    )
    for (const [element, strength, { left, top }] of positions) {
      if (!lit.has(element)) {
        if (!element.matches(CONTROLS) || element.matches(SELECT_CONTROL))
          showField(element, strength)
        else if (!show(element, strength)) continue
      } else if (lit.get(element) !== strength) {
        element.dataset.spotlightState = strength
      }
      lit.set(element, strength)
      element.style.setProperty('--spotlight-x', `${clientX - left}px`)
      element.style.setProperty('--spotlight-y', `${clientY - top}px`)
    }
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
      for (const element of [...lit.keys()])
        if ('spotlightField' in element.dataset && element.matches(':focus-within'))
          turnOff(element)
    })
  })
  const leave = (): void => {
    latest = null
    clear()
  }
  document.documentElement.addEventListener('pointerleave', leave)
  window.addEventListener('blur', leave)
}
