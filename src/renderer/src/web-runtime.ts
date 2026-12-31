declare global {
  interface Window {
    __SIXTEEN_COMPETITIVE_WEB__?: boolean
  }
}

export const isWebRuntime = (): boolean => window.__SIXTEEN_COMPETITIVE_WEB__ === true

let mobileWeb: boolean | undefined

/**
 * The web app on a phone or tablet. The game cannot run there, so everything works except
 * playing: no matchmaking, rooms or party queues.
 */
export const isMobileWeb = (): boolean =>
  (mobileWeb ??=
    isWebRuntime() &&
    (/Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent) ||
      (window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 1100)))
