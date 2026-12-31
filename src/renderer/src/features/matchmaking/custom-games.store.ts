import { waitForGameFiles } from '../skins/asset-download-gate'
import { isMobileWeb, isWebRuntime as pguardWebRuntime } from '../../web-runtime'
import { verifyInstalledNativeHelper } from './native-helper-action'
import { useWebHelperPromptStore } from './web-helper-prompt.store'
import {
  demandWebHelper,
  ensureRequiredWebHelper,
  isWebHelperRequiredError
} from './web-helper-required.store'
import { toast } from 'react-toastify'
import { translate, useLanguageStore } from '../i18n/i18n'
import { friendlyFireMessage } from './friendly-fire-message'
import { topUpRequiredText } from './custom-room-top-up'
import { create } from 'zustand'
import { saveMatchmakingPreferences } from './matchmaking-preferences'
import { useAuthStore } from '../auth/auth.store'
import type {
  CustomGameRoom,
  BotDifficulty,
  CustomGameChatMessage,
  CustomGameSettings,
  CustomGameSettingsUpdate
} from '../../../../shared/custom-games'
import type { CustomGameBetting } from '../../../../shared/custom-game-bets'
import { useMatchmakingStore } from './matchmaking.store'
import { usePartyStore } from '../party/party.store'

interface CustomGamesState {
  chatDock: HTMLDivElement | null
  setChatDock: (chatDock: HTMLDivElement | null) => void
  playView: 'matchmaking' | 'custom' | 'partner'
  playViewManuallySelected: boolean
  settingsModalOpen: boolean
  savingSettings: boolean
  openRoomSettings: () => void
  closeRoomSettings: () => void
  createModalOpen: boolean
  membershipCheckedFor: string | null | undefined
  refreshRequest: { selectedNodeId: string | null; host: string | undefined } | null
  rooms: CustomGameRoom[]
  /** The player's community betting config; null without betting enabled. */
  betting: CustomGameBetting | null
  currentRoom: CustomGameRoom | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  error: string | null
  /** The toast already showing `error`, when the action that failed opened one. */
  errorToast: string | number | null
  movingServer: boolean
  addingBot: boolean
  chatRoomId: string | null
  chatRequest: { roomId: string; hostApiUrl: string } | null
  restoreRequest: { hostApiUrl: string; matchId: string | undefined } | null
  chatEntries: CustomGameChatMessage[]
  chatDraft: string
  chatSending: boolean
  chatError: 'load' | 'send' | null
  refreshChat: () => Promise<void>
  setChatDraft: (draft: string) => void
  sendChat: () => Promise<void>
  refresh: () => Promise<void>
  restoreRoom: (hostApiUrl: string) => Promise<void>
  setPlayView: (view: 'matchmaking' | 'custom' | 'partner') => void
  preferCommunityServers: () => void
  clearUnavailableCommunityServers: () => void
  openCreateModal: () => void
  closeCreateModal: () => void
  createRoom: (settings: CustomGameSettings) => Promise<boolean>
  updateRoom: (settings: CustomGameSettingsUpdate) => Promise<boolean>
  joinRoom: (roomId: string, password?: string, hostApiUrl?: string) => Promise<boolean>
  leaveRoom: (match?: { matchId: string; hostApiUrl: string; isCustomRoom?: boolean }) => Promise<void>
  startRoom: () => Promise<void>
  addBot: (team?: 1 | 2) => Promise<void>
  setTeamCapacity: (team: 1 | 2, capacity: number) => Promise<void>
  moveMember: (playerId: string, team: 0 | 1 | 2) => Promise<void>
  moveServer: (targetNodeId: string) => Promise<boolean>
  setBotDifficulty: (playerId: string, difficulty: BotDifficulty) => Promise<void>
  kick: (playerId: string) => Promise<void>
  reset: () => void
}

const message = (error: unknown): string =>
  error instanceof Error
    ? (topUpRequiredText(error.message, useLanguageStore.getState().language, (key, params) =>
        translate(useLanguageStore.getState().language, key, params)
      ) ?? otherMessage(error))
    : 'Custom game request failed'

const otherMessage = (error: Error): string =>
  error
    ? error.message.includes('PGUARD_REQUIRED')
      ? translate(useLanguageStore.getState().language, 'pguard.roomSetup')
      : error.message.includes('legacy.error.installationRequired')
      ? translate(useLanguageStore.getState().language, 'legacy.error.installationRequired')
      : error.message.includes('Some players lack the PCash')
        ? translate(useLanguageStore.getState().language, 'customRoom.betInsufficient')
        : error.message.includes('VIP feature in your community')
          ? translate(useLanguageStore.getState().language, 'customRoom.vipRequired')
          : error.message.includes('cannot join this room')
            ? translate(useLanguageStore.getState().language, 'customRoom.joinUnavailable')
            : friendlyFireMessage(error.message)
    : ''

const mergeChat = (existing: CustomGameChatMessage[], incoming: CustomGameChatMessage[]) =>
  [...new Map([...existing, ...incoming].map((entry) => [entry.id, entry])).values()]
    .sort((left, right) => left.sentAt.localeCompare(right.sentAt))
    .slice(-100)

export const useCustomGamesStore = create<CustomGamesState>((set, get) => ({
  chatDock: null,
  setChatDock: (chatDock) => set({ chatDock }),
  playView: 'matchmaking',
  playViewManuallySelected: false,
  settingsModalOpen: false,
  savingSettings: false,
  openRoomSettings: () => {
    if (get().currentRoom?.state === 'WAITING') set({ settingsModalOpen: true, error: null })
  },
  closeRoomSettings: () => {
    if (!get().savingSettings) set({ settingsModalOpen: false, error: null })
  },
  createModalOpen: false,
  membershipCheckedFor: undefined,
  refreshRequest: null,
  rooms: [],
  betting: null,
  currentRoom: null,
  status: 'idle',
  error: null,
  errorToast: null,
  movingServer: false,
  addingBot: false,
  chatRoomId: null,
  chatRequest: null,
  restoreRequest: null,
  chatEntries: [],
  chatDraft: '',
  chatSending: false,
  chatError: null,
  setChatDraft: (chatDraft) => set({ chatDraft: chatDraft.slice(0, 300), chatError: null }),
  refreshChat: async () => {
    const room = get().currentRoom
    if (!room) {
      set({ chatRoomId: null, chatEntries: [], chatDraft: '', chatSending: false, chatError: null })
      return
    }
    const pending = get().chatRequest
    if (pending?.roomId === room.id && pending.hostApiUrl === room.hostApiUrl) return
    const request = { roomId: room.id, hostApiUrl: room.hostApiUrl }
    set({ chatRequest: request })
    if (get().chatRoomId !== room.id)
      set({
        chatRoomId: room.id,
        chatEntries: [],
        chatDraft: '',
        chatSending: false,
        chatError: null
      })
    try {
      const incoming = await window.api.customGames.getChatHistory(room.id, room.hostApiUrl)
      if (
        get().chatRequest !== request ||
        get().currentRoom?.id !== room.id ||
        get().currentRoom?.hostApiUrl !== room.hostApiUrl
      )
        return
      set((state) => ({
        chatEntries: mergeChat(state.chatEntries, incoming),
        chatError: state.chatError === 'load' ? null : state.chatError
      }))
    } catch {
      if (
        get().chatRequest === request &&
        get().currentRoom?.id === room.id &&
        get().currentRoom?.hostApiUrl === room.hostApiUrl
      )
        set({ chatError: 'load' })
    } finally {
      if (get().chatRequest === request) set({ chatRequest: null })
    }
  },
  sendChat: async () => {
    const room = get().currentRoom
    const draft = get().chatDraft.trim()
    if (!room || !draft || get().chatSending) return
    set({ chatSending: true, chatError: null })
    try {
      const entry = await window.api.customGames.sendChatMessage(room.id, draft, room.hostApiUrl)
      if (get().currentRoom?.id !== room.id) return
      set((state) => ({
        chatRoomId: room.id,
        chatEntries: mergeChat(state.chatRoomId === room.id ? state.chatEntries : [], [entry]),
        chatDraft: '',
        chatSending: false
      }))
    } catch {
      if (get().currentRoom?.id === room.id) set({ chatError: 'send', chatSending: false })
    } finally {
      if (get().currentRoom?.id === room.id) set({ chatSending: false })
    }
  },
  setPlayView: (playView) => {
    saveMatchmakingPreferences(useAuthStore.getState().session?.player.id, { playView })
    set({ playView, playViewManuallySelected: true })
  },
  preferCommunityServers: () =>
    set((state) =>
      state.playViewManuallySelected || state.playView !== 'matchmaking'
        ? state
        : { playView: 'partner' }
    ),
  clearUnavailableCommunityServers: () =>
    set((state) =>
      state.playView === 'partner'
        ? { playView: 'matchmaking', playViewManuallySelected: false }
        : state
    ),
  openCreateModal: () => {
    if (
      !get().currentRoom &&
      get().membershipCheckedFor === useMatchmakingStore.getState().selectedNodeId
    )
      set({ createModalOpen: true, error: null })
  },
  closeCreateModal: () => set({ createModalOpen: false }),
  restoreRoom: async (hostApiUrl) => {
    const previousRoom = get().currentRoom
    const matchId = useMatchmakingStore.getState().match?.matchId
    const pending = get().restoreRequest
    if (pending?.hostApiUrl === hostApiUrl && pending.matchId === matchId) return
    const request = { hostApiUrl, matchId }
    set({ restoreRequest: request })
    try {
      const currentRoom = await window.api.customGames.mine(hostApiUrl)
      // Discard a response if a leave/join or match transition happened meanwhile.
      if (
        get().restoreRequest !== request ||
        get().currentRoom !== previousRoom ||
        useMatchmakingStore.getState().match?.matchId !== matchId
      )
        return
      set({ currentRoom, ...(currentRoom ? { createModalOpen: false } : {}), error: null })
    } catch (error) {
      if (
        get().restoreRequest === request &&
        useMatchmakingStore.getState().match?.matchId === matchId
      )
        set({ error: message(error) })
    } finally {
      if (get().restoreRequest === request) set({ restoreRequest: null })
    }
  },
  refresh: async () => {
    const previousRoom = get().currentRoom
    const { selectedNodeId, nodes, match } = useMatchmakingStore.getState()
    const selectedHost = nodes.find((node) => node.id === selectedNodeId)?.publicApiUrl
    const host = previousRoom?.hostApiUrl ?? match?.hostApiUrl ?? selectedHost
    const pending = get().refreshRequest
    if (pending && pending.selectedNodeId === selectedNodeId && pending.host === host) return
    const request = { selectedNodeId, host }
    const cold = get().membershipCheckedFor !== selectedNodeId && !previousRoom
    set({ status: 'loading', refreshRequest: request })
    const lookupMembership = async () => {
      let room: CustomGameRoom | null = null
      let primaryError: unknown
      try {
        room = await window.api.customGames.mine(host)
      } catch (error) {
        primaryError = error
      }
      if (!room && cold) {
        const others = [...new Set(nodes.map((node) => node.publicApiUrl))].filter(
          (url) => url !== host
        )
        room = await Promise.any(
          others.map(async (url) => {
            const membership = await window.api.customGames.mine(url)
            if (!membership) throw new Error('No membership on this node')
            return membership
          })
        ).catch(() => null)
      }
      if (!room && primaryError) throw primaryError
      if (
        get().refreshRequest !== request ||
        get().currentRoom !== previousRoom ||
        useMatchmakingStore.getState().selectedNodeId !== selectedNodeId ||
        useMatchmakingStore.getState().match?.hostApiUrl !== match?.hostApiUrl ||
        get().addingBot ||
        get().savingSettings
      )
        return
      set({
        currentRoom: room,
        membershipCheckedFor: selectedNodeId,
        ...(room ? { createModalOpen: false } : {})
      })
    }
    try {
      const [rooms, currentRoom] = await Promise.allSettled([
        window.api.customGames.list(selectedNodeId),
        lookupMembership()
      ])
      if (get().refreshRequest !== request) return
      const failed = rooms.status === 'rejected' || currentRoom.status === 'rejected'
      if (rooms.status === 'rejected') console.warn('[CustomGames] room list failed', rooms.reason)
      if (currentRoom.status === 'rejected')
        console.warn('[CustomGames] room restore failed', currentRoom.reason)
      set({
        ...(rooms.status === 'fulfilled'
          ? { rooms: rooms.value.rooms, betting: rooms.value.betting }
          : {}),
        status: failed ? 'error' : 'ready',
        error: get().settingsModalOpen
          ? get().error
          : failed
            ? translate(useLanguageStore.getState().language, 'customGames.refreshUnavailable')
            : null
      })
    } catch (error) {
      console.warn('[CustomGames] refresh failed', error)
      set({
        status: 'error',
        error: translate(useLanguageStore.getState().language, 'customGames.refreshUnavailable')
      })
    } finally {
      if (get().refreshRequest === request) set({ refreshRequest: null })
    }
  },
  createRoom: async (settings) => {
    if (isMobileWeb()) return false
    if (!(await ensureRequiredWebHelper(() => void get().createRoom(settings)))) return false
    if (!(await waitForGameFiles(settings.mode))) return false
    set({ error: null })
    const feedback = toast.loading(
      translate(useLanguageStore.getState().language, 'customRoom.saving')
    )
    try {
      const currentRoom = await window.api.customGames.create(settings)
      set({ currentRoom, status: 'ready' })
      toast.update(feedback, {
        render: translate(useLanguageStore.getState().language, 'customGames.create'),
        type: 'success',
        isLoading: false,
        autoClose: 3000,
        closeButton: true
      })
      void usePartyStore.getState().refresh()
      await get().refresh()
      return true
    } catch (error) {
      if (isWebHelperRequiredError(error)) {
        // The server last saw the helper too long ago; look for it again.
        demandWebHelper()
        const reason = translate(useLanguageStore.getState().language, 'webHelperRequired.title')
        set({ error: reason })
        toast.update(feedback, { render: reason, type: 'error', isLoading: false, autoClose: 5000 })
        return false
      }
      if (
        error instanceof Error &&
        error.message.includes('Leave your current custom game first')
      ) {
        const room = await window.api.customGames.mine().catch(() => null)
        if (room) {
          set({ currentRoom: room, createModalOpen: false, status: 'ready', error: null })
          toast.update(feedback, {
            render: translate(useLanguageStore.getState().language, 'customGames.restored'),
            type: 'success',
            isLoading: false,
            autoClose: 3000,
            closeButton: true
          })
          return true
        }
      }
      // The Play page redraws this same toast with a title and, where it helps, a Top up button.
      set({ error: message(error), errorToast: feedback })
      toast.update(feedback, {
        render: message(error),
        type: 'error',
        isLoading: false,
        autoClose: 5000,
        closeButton: true
      })
      return false
    }
  },
  updateRoom: async (settings) => {
    const room = get().currentRoom
    if (!room || room.state !== 'WAITING' || get().savingSettings) return false
    const t = (key: Parameters<typeof translate>[1]): string =>
      translate(useLanguageStore.getState().language, key)
    const feedback = toast.loading(t('customRoom.saving'))
    let saved = false
    set({ error: null, savingSettings: true })
    try {
      if (settings.requirePguard && pguardWebRuntime() && !(await verifyInstalledNativeHelper()))
        throw new Error(t('pguard.hostHelper'))
      const currentRoom = await window.api.customGames.update(room.id, settings, room.hostApiUrl)
      if (get().currentRoom?.id !== room.id || get().currentRoom?.hostApiUrl !== room.hostApiUrl)
        return false
      set((state) => ({
        currentRoom,
        rooms: state.rooms.map((candidate) => (candidate.id === room.id ? currentRoom : candidate)),
        settingsModalOpen: false
      }))
      saved = true
      return true
    } catch (error) {
      if (get().currentRoom?.id === room.id) set({ error: message(error) })
      return false
    } finally {
      set({ savingSettings: false })
      toast.update(feedback, {
        render: t(saved ? 'customRoom.saved' : 'customRoom.saveFailed'),
        type: saved ? 'success' : 'error',
        isLoading: false,
        autoClose: 5000,
        closeButton: true
      })
    }
  },
  joinRoom: async (roomId, password, hostApiUrl) => {
    if (isMobileWeb()) return false
    if (!(await ensureRequiredWebHelper(() => void get().joinRoom(roomId, password, hostApiUrl))))
      return false
    const room = get().rooms.find(candidate => candidate.id === roomId)
    if (!room || !(await waitForGameFiles(room.mode))) return false
    if (get().rooms.find(candidate => candidate.id === roomId)?.mode !== room.mode) return false
    const t = (key: 'pguard.join' | 'pguard.joined' | 'pguard.roomSetup') => translate(useLanguageStore.getState().language, key)
    const feedback = toast.loading(t('pguard.join'))
    set({ error: null })
    try {
      if (get().rooms.some(room => room.id === roomId && room.requirePguard) && pguardWebRuntime() && !(await verifyInstalledNativeHelper()))
        throw new Error(t('pguard.roomSetup'))
      set({ currentRoom: await window.api.customGames.join(roomId, password, hostApiUrl) })
      void usePartyStore.getState().refresh()
      await get().refresh()
      toast.update(feedback, { render: t('pguard.joined'), type: 'success', isLoading: false, autoClose: 3000 })
      return true
    } catch (error) {
      if (isWebHelperRequiredError(error)) {
        // The server last saw the helper too long ago; look for it again.
        demandWebHelper()
        const reason = translate(useLanguageStore.getState().language, 'webHelperRequired.title')
        set({ error: reason, errorToast: feedback })
        toast.update(feedback, { render: reason, type: 'error', isLoading: false, autoClose: 5000 })
        return false
      }
      const outdated = error instanceof Error && error.message.includes('PGUARD_REQUIRED')
      if (outdated && pguardWebRuntime())
        useWebHelperPromptStore.setState({ nativeReady: false, competitiveReady: false, status: 'outdated-rust' })
      const reason = outdated ? t('pguard.roomSetup') : message(error)
      set({ error: reason, errorToast: feedback })
      toast.update(feedback, { render: reason, type: 'error', isLoading: false, autoClose: 5000 })
      return false
    }
  },
  leaveRoom: async (match) => {
    const room = get().currentRoom
    const target = match && room?.matchId !== match.matchId
      ? (match.isCustomRoom ? { id: match.matchId, matchId: match.matchId, hostApiUrl: match.hostApiUrl } : null)
      : room
    if (!target) return
    set({ error: null })
    try {
      await window.api.customGames.leave(target.id, target.hostApiUrl)
      if (target.matchId) useMatchmakingStore.getState().exitCustomMatch(target.matchId)
      set({ currentRoom: null, settingsModalOpen: false })
      await get().refresh()
    } catch (error) {
      set({ error: message(error) })
    }
  },
  startRoom: async () => {
    const room = get().currentRoom
    if (!room || get().savingSettings || get().settingsModalOpen) return
    if (!(await ensureRequiredWebHelper(() => void get().startRoom(), true))) return
    set({ error: null })
    try {
      set({ currentRoom: await window.api.customGames.start(room.id, room.hostApiUrl) })
    } catch (error) {
      const text = message(error)
      set({ error: text })
      toast.error(text)
    }
  },
  addBot: async (team) => {
    const room = get().currentRoom
    if (!room || get().addingBot) return
    set({ error: null, addingBot: true })
    try {
      const roomWithBot = await window.api.customGames.addBot(room.id, room.hostApiUrl)
      if (get().currentRoom?.id !== room.id) return
      set({ currentRoom: roomWithBot })
      const previousMemberIds = new Set(room.members.map(({ id }) => id))
      const addedBot = roomWithBot.members.find(
        (member) => member.isBot && !previousMemberIds.has(member.id)
      )
      const currentRoom =
        team && addedBot && addedBot.team !== team
          ? await window.api.customGames.moveMember(room.id, addedBot.id, team, room.hostApiUrl)
          : roomWithBot
      if (get().currentRoom?.id === room.id) set({ currentRoom })
    } catch (error) {
      if (get().currentRoom?.id === room.id) set({ error: message(error) })
    } finally {
      set({ addingBot: false })
    }
  },
  setTeamCapacity: async (team, capacity) => {
    const room = get().currentRoom
    if (!room) return
    set({ error: null })
    try {
      set({
        currentRoom: await window.api.customGames.setTeamCapacity(
          room.id,
          team,
          capacity,
          room.hostApiUrl
        )
      })
    } catch (error) {
      set({ error: message(error) })
    }
  },
  moveMember: async (playerId, team) => {
    const room = get().currentRoom
    if (!room) return
    set({ error: null })
    try {
      set({
        currentRoom: await window.api.customGames.moveMember(
          room.id,
          playerId,
          team,
          room.hostApiUrl
        )
      })
    } catch (error) {
      set({ error: message(error) })
    }
  },
  moveServer: async (targetNodeId) => {
    const room = get().currentRoom
    if (!room || get().movingServer) return false
    set({ error: null, movingServer: true })
    try {
      set({
        currentRoom: await window.api.customGames.moveServer(room.id, targetNodeId, room.hostApiUrl)
      })
      return true
    } catch (error) {
      set({ error: message(error) })
      return false
    } finally {
      set({ movingServer: false })
    }
  },
  setBotDifficulty: async (playerId, difficulty) => {
    const room = get().currentRoom
    if (!room) return
    set({ error: null })
    const updated = await window.api.customGames.setBotDifficulty(
      room.id,
      playerId,
      difficulty,
      room.hostApiUrl
    )
    if (get().currentRoom?.id === room.id) set({ currentRoom: updated })
  },
  kick: async (playerId) => {
    const room = get().currentRoom
    if (!room) return
    set({ error: null })
    try {
      set({
        currentRoom: await window.api.customGames.kick(room.id, playerId, room.hostApiUrl)
      })
      await get().refresh()
    } catch (error) {
      set({ error: message(error) })
    }
  },
  reset: () =>
    set({
      playView: 'matchmaking',
      playViewManuallySelected: false,
      rooms: [],
      refreshRequest: null,
      membershipCheckedFor: undefined,
      createModalOpen: false,
      betting: null,
      currentRoom: null,
      settingsModalOpen: false,
      savingSettings: false,
      status: 'idle',
      error: null,
      addingBot: false,
      chatRoomId: null,
      chatRequest: null,
      restoreRequest: null,
      chatEntries: [],
      chatDraft: '',
      chatSending: false,
      chatError: null
    })
}))
