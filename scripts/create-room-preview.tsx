// Create Room with fake data. Run: npx vite --config scripts/custom-bets-preview.vite.config.ts
// then open /scripts/create-room-preview.html (?user=boss sets the player, ?long=1 uses long mode names, ?lang=ru a language, ?edit=1 shows Room settings; ?theme=vgui2 and ?bets=1 change the scene).
import '../src/renderer/src/assets/main.css'
import '../src/renderer/src/features/matchmaking/room-lobby.css'
import 'react-toastify/dist/ReactToastify.css'
import { createRoot } from 'react-dom/client'
import type { JSX } from 'react'
import { ToastContainer, toast } from 'react-toastify'
import type { CustomGameRoom } from '../src/shared/custom-games'
import { setCommunityModeNames, type MatchmakingMap } from '../src/shared/matchmaking'
import { useLanguageStore } from '../src/renderer/src/features/i18n/i18n'
import { CreateCustomGameModal } from '../src/renderer/src/features/matchmaking/CreateCustomGameModal'
import { RoomSettingsModal } from '../src/renderer/src/features/matchmaking/RoomSettingsModal'
import { useAuthStore } from '../src/renderer/src/features/auth/auth.store'
import { useCustomGamesStore } from '../src/renderer/src/features/matchmaking/custom-games.store'
import { useMatchmakingStore } from '../src/renderer/src/features/matchmaking/matchmaking.store'
import { useLauncherThemeStore } from '../src/renderer/src/features/settings/launcher-theme.store'

const query = new URLSearchParams(location.search)
const language = query.get('lang')
if (language) useLanguageStore.setState({ language: language as never })
if (query.has('long'))
  setCommunityModeNames({
    unrated_room: 'Olaguer Geyming Friday Night Competitive Scrimmage',
    ffa: 'Supercalifragilisticexpialidociousdeathmatch'
  })
const vgui = query.get('theme') === 'vgui2'

const map = (
  id: string,
  displayName: string,
  customModes: MatchmakingMap['customModes'],
  feedbackEnabled = false
): MatchmakingMap => ({
  id,
  displayName,
  game: 'cs16',
  previewUrl: null,
  feedbackEnabled,
  supportedModes: [],
  webModes: [],
  customModes
})
const room: CustomGameRoom = {
  id: '11111111-1111-4111-8111-111111111111',
  ownerId: 'preview',
  name: 'Friday scrim',
  mode: 'unrated',
  mapId: 'de_inferno',
  roundTimeMinutes: 1.75,
  friendlyFire: true,
  defaultBotDifficulty: 'normal',
  state: 'WAITING',
  maxPlayers: 18,
  teamOneCapacity: 5,
  teamTwoCapacity: 5,
  hasPassword: true,
  betTeamStakeLocalMinor: null,
  matchId: null,
  createdAt: new Date().toISOString(),
  hostNodeId: 'preview',
  region: 'sea',
  hostApiUrl: 'http://127.0.0.1:3000',
  members: []
}
const maps = [
  map('de_dust2', 'Dust II', ['unrated', '2v2', 'cs13_3v3', 'ffa']),
  map('de_inferno', 'Inferno', ['unrated', '2v2', 'cs13_3v3'], true),
  map('de_nuke', 'Nuke', ['unrated', 'cs13_3v3']),
  map('de_dust', 'Dust', ['unrated', 'cs13_3v3', 'ffa']),
  map('cs_italy', 'Italy', ['unrated', 'cs13_3v3', 'ffa']),
  map('cs_assault', 'Assault', ['unrated', 'cs13_3v3', 'ffa']),
  map('de_mirage', 'Mirage', ['unrated', '2v2'], true),
  map('cs_office', 'Office', ['ffa']),
  map('fy_iceworld', 'Iceworld', ['arena'])
]

useLauncherThemeStore.setState({ theme: vgui ? 'vgui2' : 'latest', hasPreference: true })
document.documentElement.dataset.launcherTheme = vgui ? 'vgui2' : 'latest'
useAuthStore.setState({
  session: {
    token: 'preview',
    expiresAt: '',
    player: {
      id: 'preview',
      username: query.get('user') ?? 'hydroJ',
      email: null,
      mmr: 1000,
      level: 1,
      levelTitle: '',
      points: 0,
      flagCountryCode: null
    }
  } as never
})
useMatchmakingStore.setState({
  mapsStatus: 'ready',
  customModes: ['unrated', '2v2', 'cs13_3v3', 'ffa', 'arena'],
  selectedMode: 'unrated'
})
useCustomGamesStore.setState({
  createModalOpen: true,
  betting: query.has('bets')
    ? {
        enabled: true,
        currency: {
          code: 'PHP',
          symbol: '₱',
          name: 'Philippine Peso',
          prioritizeLocal: true,
          localPerPcashMicros: 4_000_000
        },
        presets: [
          { localMinor: 10_000, pcash: 25 },
          { localMinor: 20_000, pcash: 50 },
          { localMinor: 50_000, pcash: 125 }
        ],
        custom: { enabled: true }
      }
    : null,
  settingsModalOpen: true,
  updateRoom: async (settings) => {
    console.log('updateRoom', settings)
    useCustomGamesStore.setState({ savingSettings: true })
    await new Promise((resolve) => setTimeout(resolve, 1200))
    useCustomGamesStore.setState({ savingSettings: false, settingsModalOpen: false })
    toast.success('Room saved (preview)')
    return true
  },
  createRoom: async (settings) => {
    console.log('createRoom', settings)
    await new Promise((resolve) => setTimeout(resolve, 1200))
    toast.success('Room created (preview)')
    return true
  }
})

export function Preview(): JSX.Element {
  const editing = query.has('edit')
  const open = useCustomGamesStore((state) =>
    editing ? state.settingsModalOpen : state.createModalOpen
  )
  return (
    <>
      <ToastContainer theme="dark" />
      <button
        type="button"
        className="m-6 border border-white/20 px-4 py-2 text-white"
        onClick={() =>
          useCustomGamesStore.setState({ createModalOpen: true, settingsModalOpen: true })
        }
      >
        {editing ? 'Room settings' : 'Create room'}
      </button>
      {open &&
        (editing ? (
          <RoomSettingsModal room={room} maps={maps} />
        ) : (
          <CreateCustomGameModal maps={maps} />
        ))}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<Preview />)
