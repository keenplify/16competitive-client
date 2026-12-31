import { isMobileWeb } from '../renderer/src/web-runtime'
import { publicLiveMatch } from './public-live-route'

/** The layout is drawn as if the screen's short side were this tall. */
const VIRTUAL_SHORT_SIDE = 480

/**
 * The app is laid out for a desktop window. A phone in landscape is about 390 pixels tall, which
 * is too little for it, so the page is drawn smaller: a phone then shows the same picture as a
 * window 480 pixels tall. Tablets are tall enough and keep their size.
 */
export function prepareMobileWeb(): void {
  if (!isMobileWeb()) return
  // The replay viewer has phone styles of its own, which this class turns on.
  document.documentElement.classList.add('mobile-web')
  const viewport = document.querySelector('meta[name="viewport"]')
  if (publicLiveMatch(window.location.pathname)) {
    // The watch page is only the viewer: it keeps its size and takes the whole
    // screen, also the strips beside a phone's camera notch.
    // The page itself never zooms: a pinch belongs to the viewer's track. A phone
    // that zooms a page this heavy can run out of memory and load it again.
    viewport?.setAttribute(
      'content',
      'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover'
    )
    // Safari ignores that setting; it asks through this event of its own.
    document.addEventListener('gesturestart', (event) => event.preventDefault())
    return
  }
  const scale = Math.min(
    1,
    Math.max(0.7, Math.min(window.screen.width, window.screen.height) / VIRTUAL_SHORT_SIDE)
  )
  if (scale === 1) return
  const fixed = scale.toFixed(3)
  viewport?.setAttribute(
    'content',
    `width=device-width, initial-scale=${fixed}, minimum-scale=${fixed}, maximum-scale=${fixed}, user-scalable=no`
  )
}
