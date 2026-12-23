import { useCallback, useSyncExternalStore } from 'react'
import type { LobbyPageId } from '../../../features/navigation/navigation.store'

const subscribe = (onChange: () => void): (() => void) => {
  // Capture also sees the Settings page's independent scrolling container.
  document.addEventListener('scroll', onChange, { capture: true, passive: true })
  window.addEventListener('resize', onChange, { passive: true })
  return () => {
    document.removeEventListener('scroll', onChange, true)
    window.removeEventListener('resize', onChange)
  }
}

export function useHeaderScrolled(page: LobbyPageId): boolean {
  const getSnapshot = useCallback((): boolean => {
    const pageScroller = document.querySelector(`[data-page-scroll="${page}"]`)
    return (
      (document.scrollingElement?.scrollTop ?? window.scrollY) > 0 ||
      (pageScroller?.scrollTop ?? 0) > 0
    )
  }, [page])
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}

/**
 * Whether the page is scrolled past its first screen, so what was behind the
 * header there (the home view's scene) has left and plain page content is
 * under it. The header then turns solid.
 */
export function useHeaderPastFirstScreen(page: LobbyPageId): boolean {
  const getSnapshot = useCallback((): boolean => {
    const pageScroller = document.querySelector(`[data-page-scroll="${page}"]`)
    if (!pageScroller) return false
    const header = Number.parseFloat(getComputedStyle(pageScroller).paddingTop) || 0
    // The first screen is the scroller's height less the header's own strip.
    return pageScroller.scrollTop >= pageScroller.clientHeight - header - 1
  }, [page])
  return useSyncExternalStore(subscribe, getSnapshot, () => false)
}
