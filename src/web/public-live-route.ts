/** A shareable spectator route. Only UUIDs are accepted; no endpoint comes from the URL. */
export function publicLiveMatch(pathname: string): string | null {
  return (
    /^\/pwa\/live\/([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/?$/i.exec(pathname)?.[1] ?? null
  )
}
