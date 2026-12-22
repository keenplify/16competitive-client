// The real Communities page on made-up communities and servers, for the public
// programs page screenshots:
//   npx vite --config scripts/profile-preview.config.mts
//   http://127.0.0.1:5191/scripts/communities-preview.html?view=discover (or ?view=servers)
import { createRoot } from 'react-dom/client'
import '../src/renderer/src/assets/main.css'
import dustBackground from '../src/renderer/src/assets/dust.jpg'
import { CommunitiesPage } from '../src/renderer/src/features/communities/CommunitiesPage'
import { useCommunitiesStore } from '../src/renderer/src/features/communities/communities.store'
import { LobbyNavigation } from '../src/renderer/src/components/ui/lobby/Navigation'
import { useAuthStore } from '../src/renderer/src/features/auth/auth.store'
import { useNavigationStore } from '../src/renderer/src/features/navigation/navigation.store'
import { useLanguageStore } from '../src/renderer/src/features/i18n/i18n'
import type { CommunityCard } from '../src/shared/community-directory'
import type { PartnerServerStatus } from '../src/shared/partner-community'

const logo = (initials: string, from: string, to: string, mark: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="640" height="360" fill="url(#g)"/><g fill="none" stroke="#fff" stroke-width="10" opacity=".9">${mark}</g><text x="320" y="212" fill="#fff" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="92" text-anchor="middle">${initials}</text></svg>`
  )}`
const shield = '<path d="M320 40 470 90V200Q470 285 320 330 170 285 170 200V90Z"/>'
const scope =
  '<circle cx="320" cy="180" r="135"/><path d="M320 15v60M320 285v60M155 180h60M425 180h60"/>'
const hexagon = '<path d="M320 35 452 108V252L320 325 188 252V108Z"/>'
const diamond = '<path d="M320 25 490 180 320 335 150 180Z"/>'

const openSlot = (width: number, height: number, plusY: number): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#10181d"/><rect x="24" y="24" width="${width - 48}" height="${height - 48}" fill="none" stroke="#b9f241" stroke-width="6" stroke-dasharray="26 18"/><path d="M${width / 2} ${plusY - 55}v110M${width / 2 - 55} ${plusY}h110" stroke="#b9f241" stroke-width="16"/></svg>`
  )}`

const community = (
  id: number,
  name: string,
  description: string,
  imageUrl: string,
  categories: CommunityCard['categories'],
  country: string | null,
  serverCount: number,
  memberCount: number | null
): CommunityCard => ({
  id: `00000000-0000-4000-8000-00000000000${id}`,
  name,
  description,
  imageUrl,
  categories,
  countries: country ? [country] : [],
  serverCount,
  memberCount
})
const communities = [
  community(
    1,
    'Sample Strike Club',
    'Pub nights, deathmatch warmups and weekend 5v5s. New players welcome.',
    logo('SSC', '#0b3a6f', '#1e88c9', shield),
    ['pub', 'deathmatch', 'awp'],
    'PH',
    4,
    1284
  ),
  community(
    2,
    'Demo Zombie Night',
    'Zombie servers with fresh maps every Friday.',
    logo('DZN', '#17351d', '#4f9a3a', hexagon),
    ['zombie'],
    'BR',
    2,
    642
  ),
  community(
    3,
    'Example KZ Climbers',
    'Climb maps for every level, from first jumps to long routes.',
    logo('KZ', '#4a1d5f', '#b0499b', diamond),
    ['kz', 'surf'],
    'PL',
    3,
    418
  ),
  community(
    4,
    'Placeholder AWP Arena',
    'Fast AWP and aim rounds, open all day.',
    logo('AWP', '#5f1a16', '#d0573a', scope),
    ['awp', 'aim'],
    'ID',
    2,
    367
  ),
  community(
    5,
    'Your server could be here',
    'Bring your community and list your servers for players to find.',
    openSlot(640, 360, 180),
    [],
    null,
    0,
    null
  ),
  community(
    6,
    'Mockup Jailbreak',
    'Jailbreak with active admins and clear rules.',
    logo('MJB', '#22303a', '#5c7f95', shield),
    ['jailbreak', 'other'],
    'IN',
    1,
    176
  )
]
// 192.0.2.0/24 is reserved for documentation, so no address here is a real server.
const server = (
  id: number,
  name: string,
  category: PartnerServerStatus['category'],
  map: string,
  players: number,
  maxPlayers: number,
  pingMs: number
): PartnerServerStatus => ({
  id: `10000000-0000-4000-8000-00000000000${id}`,
  name,
  host: `192.0.2.${id}`,
  port: 27015,
  category,
  countryCode: 'PH',
  gameVersion: 'cs16',
  online: true,
  map,
  players,
  maxPlayers,
  pingMs,
  pingSource: 'client'
})
const servers = [
  server(1, 'Sample Pub #1', 'pub', 'de_dust2', 24, 32, 18),
  server(2, 'Sample Deathmatch', 'deathmatch', 'de_inferno', 17, 24, 21),
  server(3, 'Sample AWP', 'awp', 'cs_italy', 11, 20, 24),
  // Unknown status shows dashes, so the open slot carries no made-up figures.
  {
    ...server(4, 'Your server could be here', 'other', '', 0, 0, 0),
    imageUrl: openSlot(500, 560, 150),
    countryCode: null,
    map: 'Any map, any mode',
    online: null,
    players: null,
    maxPlayers: null,
    pingMs: null
  }
]

// Anything this page does not need stays pending instead of reaching a real API.
const answers: Record<string, (...args: unknown[]) => unknown> = {
  'communityDirectory.list': () => ({
    preferredCommunity: null,
    currentCommunity: communities[0],
    communities,
    currentCommunityId: communities[0].id,
    canBypassLeaveRestriction: false,
    viewerCountryCode: 'PH',
    nextCursor: null
  }),
  'partnerServers.list': () => servers
}
const area = (name: string): object =>
  new Proxy(
    {},
    {
      get: (_, method: string) =>
        /^on[A-Z]/.test(method)
          ? () => () => undefined
          : (...args: unknown[]) => {
              const answer = answers[`${name}.${method}`]
              return answer ? Promise.resolve(answer(...args)) : new Promise(() => undefined)
            }
    }
  )
window.api = new Proxy({}, { get: (_, name: string) => area(name) }) as typeof window.api

const view = new URLSearchParams(location.search).get('view')
useLanguageStore.setState({ language: 'en' })
useNavigationStore.setState({ page: 'communities' })
useAuthStore.setState({
  status: 'authenticated',
  session: {
    player: { id: '20000000-0000-4000-8000-000000000001', username: 'sample_player', mmr: 1500 }
  }
} as never)
useCommunitiesStore.getState().setView(view === 'servers' ? 'home' : 'discover')

createRoot(document.getElementById('root')!).render(
  <main
    className="relative min-h-screen bg-neutral-950 bg-cover bg-center bg-fixed text-white"
    style={{ backgroundImage: `url(${dustBackground})` }}
  >
    <LobbyNavigation
      activePage="communities"
      onNavigate={() => undefined}
      showBackToLobby
      locked={false}
      missionsOpen={false}
      onToggleMissions={() => undefined}
      missionSnapshot={null}
      missionLoading={false}
      missionError={null}
      showDeferredSurvey={false}
      onOpenDeferredSurvey={() => undefined}
    />
    <div className="relative z-10 min-h-screen bg-black/55 pt-16 backdrop-blur-md sm:pt-20">
      <CommunitiesPage friendsCollapsed />
    </div>
  </main>
)
