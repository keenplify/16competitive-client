import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { create } from 'zustand'
import { translate, useLanguageStore } from '../i18n/i18n'
import type {
  Party,
  PartyInvitationDecision,
  PendingPartyInvitation
} from '../../../../shared/party'
import type { GlobalChatMessage, PartyChatEvent } from '../../../../shared/matchmaking'
import { serverClockNow } from '../../../../shared/server-clock'
import { useAuthStore } from '../auth/auth.store'
import { playChatMessageSound } from '../chat/chat-message-sound'
import { useLobbyLoadoutStore } from './lobby-loadout.store'
import { buildMarketingLobby, MARKETING_LOBBY_ENABLED } from './marketing-lobby'
import { isMobileWeb } from '../../web-runtime'

/** A party exists to queue together, and a phone or tablet cannot play. */
const MOBILE_PARTY_MESSAGE = 'Parties are available on desktop only.'
import { communityLinks, resolveCommunityLinks } from '../community/links'

type PartyRequestStatus = 'idle' | 'loading' | 'inviting' | 'responding' | 'leaving'
export type ChatTab = 'party' | 'room' | 'language' | 'global' | 'community'

export interface CommunityChatAnnouncement {
  id: string
  label: string
  href: string
  sentAt: string
}

interface PartyState {
  party: Party | null
  invitations: PendingPartyInvitation[]
  inviteUsername: string
  status: PartyRequestStatus
  error: string | null
  notice: string | null
  chatEntries: PartyChatEvent[]
  chatDraft: string
  chatSending: boolean
  chatError: string | null
  chatTab: ChatTab
  chatTabChosen: boolean
  communityChatDefaultApplied: boolean
  globalChatEntries: GlobalChatMessage[]
  communityAnnouncement: CommunityChatAnnouncement | null
  languageChatEntries: GlobalChatMessage[]
  globalChatLanguage: string
  globalChatDraft: string
  globalChatSending: boolean
  globalChatError: string | null
  languageChatDraft: string
  languageChatSending: boolean
  languageChatError: string | null
  start: () => void
  stop: () => void
  refresh: () => Promise<void>
  setInviteUsername: (username: string) => void
  invite: () => Promise<void>
  invitePlayer: (username: string) => Promise<void>
  respond: (invitationId: string, decision: PartyInvitationDecision) => Promise<void>
  leave: () => Promise<void>
  setChatDraft: (message: string) => void
  sendChat: () => Promise<void>
  clearChat: () => void
  setChatTab: (tab: ChatTab) => void
  preferCommunityChat: () => void
  setGlobalChatDraft: (message: string) => void
  setLanguageChatDraft: (message: string) => void
  setGlobalChatLanguage: (language: string) => Promise<void>
  sendGlobalChat: () => Promise<void>
  maybeShowCommunityAnnouncement: () => void
  sendLanguageChat: () => Promise<void>
  reset: () => void
}

let removePartyEventListener: (() => void) | null = null
let removeDiscordJoinListener: (() => void) | null = null
let chatExpiryTimer: ReturnType<typeof setInterval> | null = null
let partyRefreshInFlight: Promise<void> | null = null
let partyRefreshQueued = false
let chatPlayerId: string | null = null
const MAX_CHAT_ENTRIES = 100
const PUBLIC_CHAT_WINDOW_MS = 24 * 60 * 60 * 1000
const COMMUNITY_ANNOUNCEMENT_COOLDOWN_MS = 30 * 60 * 1000
const COMMUNITY_ANNOUNCEMENT_STORAGE_KEY = '16competitive.community-announcement'
const socialLinks = communityLinks.filter(({ label }) => label !== 'Ko-fi')
const communityAnnouncementMemory = new Map<string, { shownAt: number; index: number }>()

const readCommunityAnnouncementState = (
  playerId: string
): { shownAt: number; index: number } | null => {
  const fallback = communityAnnouncementMemory.get(playerId) ?? null
  try {
    const raw = window.localStorage.getItem(`${COMMUNITY_ANNOUNCEMENT_STORAGE_KEY}.${playerId}`)
    if (!raw) return fallback
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) return fallback
    const { shownAt, index } = value as Record<string, unknown>
    return typeof shownAt === 'number' &&
      Number.isFinite(shownAt) &&
      typeof index === 'number' &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < socialLinks.length
      ? { shownAt, index }
      : fallback
  } catch {
    return fallback
  }
}

const writeCommunityAnnouncementState = (
  playerId: string,
  state: { shownAt: number; index: number }
): void => {
  communityAnnouncementMemory.set(playerId, state)
  try {
    window.localStorage.setItem(
      `${COMMUNITY_ANNOUNCEMENT_STORAGE_KEY}.${playerId}`,
      JSON.stringify(state)
    )
  } catch {
    // Keep the in-memory cooldown when local storage is unavailable.
  }
}

const recentGlobalChatEntries = (entries: GlobalChatMessage[]): GlobalChatMessage[] => {
  const now = serverClockNow()
  return entries.filter(({ sentAt }) => {
    const timestamp = Date.parse(sentAt)
    return Number.isFinite(timestamp) && timestamp > now - PUBLIC_CHAT_WINDOW_MS
  })
}

const appendChatEntry = (entries: PartyChatEvent[], entry: PartyChatEvent): PartyChatEvent[] => {
  if (entries.some(({ id }) => id === entry.id)) return entries
  return [...entries, entry].slice(-MAX_CHAT_ENTRIES)
}

const mergeGlobalChatEntries = (
  entries: GlobalChatMessage[],
  incoming: GlobalChatMessage[]
): GlobalChatMessage[] => {
  const messages = new Map(entries.map((entry) => [entry.id, entry]))
  for (const entry of incoming) messages.set(entry.id, entry)
  return recentGlobalChatEntries([...messages.values()])
    .sort((left, right) => left.sentAt.localeCompare(right.sentAt))
    .slice(-MAX_CHAT_ENTRIES)
}

const readableError = (error: unknown): string => {
  if (!(error instanceof Error)) return 'Party request failed.'
  const remoteError = error.message.match(/Error: (.+)$/)
  return remoteError?.[1] ?? error.message
}

export const usePartyStore = create<PartyState>((set, get) => ({
  party: null,
  invitations: [],
  inviteUsername: '',
  status: 'idle',
  error: null,
  notice: null,
  chatEntries: [],
  chatDraft: '',
  chatSending: false,
  chatError: null,
  chatTab: 'language',
  chatTabChosen: false,
  communityChatDefaultApplied: false,
  globalChatEntries: [],
  communityAnnouncement: null,
  languageChatEntries: [],
  globalChatLanguage: 'en',
  globalChatDraft: '',
  globalChatSending: false,
  globalChatError: null,
  languageChatDraft: '',
  languageChatSending: false,
  languageChatError: null,

  start: () => {
    if (removePartyEventListener) return

    const playerId = useAuthStore.getState().session?.player.id ?? null
    if (chatPlayerId !== playerId) {
      set({
        chatEntries: [],
        globalChatEntries: [],
        languageChatEntries: [],
        communityAnnouncement: null
      })
      chatPlayerId = playerId
    }

    if (MARKETING_LOBBY_ENABLED) {
      // A no-op listener doubles as the existing started/stopped lifecycle marker.
      removePartyEventListener = () => undefined
      void get().refresh()
      return
    }

    removeDiscordJoinListener = window.api.party.onDiscordJoinResult((result) => {
      if (result.ok) {
        set({
          party: result.party,
          status: 'idle',
          error: null,
          notice: translate(useLanguageStore.getState().language, 'webHelper.discordJoined')
        })
      } else {
        set({
          error:
            result.code === 'inviteUnavailable'
              ? translate(useLanguageStore.getState().language, 'webHelper.discordInviteFailed')
              : result.message,
          notice: null
        })
      }
    })

    removePartyEventListener = window.api.matchmaking.onEvent((event) => {
      // Main may replay authenticated when connect() is called on an open socket.
      // The server follows a real authentication with fresh chat history.
      if (event.type === 'party_chat_message' || event.type === 'party_chat_notification') {
        if (event.type === 'party_chat_message') {
          const playerId = useAuthStore.getState().session?.player.id
          const alreadyKnown = get().chatEntries.some((entry) => entry.id === event.id)
          if (!alreadyKnown && event.sender.id !== playerId) playChatMessageSound()
        }
        set((state) => ({ chatEntries: appendChatEntry(state.chatEntries, event) }))
      }
      if (event.type === 'global_chat_message') {
        set((state) => {
          if (event.scope === 'global') {
            return { globalChatEntries: mergeGlobalChatEntries(state.globalChatEntries, [event]) }
          }
          return event.language === state.globalChatLanguage
            ? { languageChatEntries: mergeGlobalChatEntries(state.languageChatEntries, [event]) }
            : {}
        })
      }
      if (event.type === 'global_chat_message_deleted') {
        set((state) => {
          if (event.scope === 'global') {
            return {
              globalChatEntries: state.globalChatEntries.filter((entry) => entry.id !== event.id)
            }
          }
          return event.language === state.globalChatLanguage
            ? {
                languageChatEntries: state.languageChatEntries.filter(
                  (entry) => entry.id !== event.id
                )
              }
            : {}
        })
      }
      if (event.type === 'global_chat_history') {
        set((state) => {
          if (event.scope === 'global') {
            return {
              globalChatEntries: mergeGlobalChatEntries(state.globalChatEntries, event.messages)
            }
          }
          return event.language === state.globalChatLanguage
            ? {
                languageChatEntries: mergeGlobalChatEntries(
                  state.languageChatEntries,
                  event.messages
                )
              }
            : {}
        })
        return
      }
      if (event.type === 'match_found') {
        const partyId = get().party?.id
        if (partyId) {
          const entries: PartyChatEvent[] = [
            {
              type: 'party_chat_notification',
              id: `match-found:${event.matchId}`,
              partyId,
              code: 'MATCH_FOUND',
              message: `Match found on ${event.mapId} for ${event.mode}.`,
              sentAt: new Date(serverClockNow()).toISOString()
            },
            {
              type: 'party_chat_notification',
              id: `match-players:${event.matchId}`,
              partyId,
              code: 'MATCH_FOUND',
              message: `Players: ${[...event.teams.teamA, ...event.teams.teamB]
                .map(({ username }) => username)
                .join(', ')}.`,
              sentAt: new Date(serverClockNow()).toISOString()
            }
          ]
          set((state) => ({
            chatEntries: entries.reduce(appendChatEntry, state.chatEntries)
          }))
        }
      }
      const partyId = get().party?.id
      if (partyId) {
        const notification = (() => {
          switch (event.type) {
            case 'match_ready_check':
              return {
                id: `match-ready-check:${event.matchId}:${event.deadline}`,
                code: 'MATCH_READY' as const,
                message: 'Match found. Waiting for players to accept.'
              }
            case 'match_ready_updated':
              return {
                id: `match-ready-updated:${event.matchId}:${event.playersRequired}:${[...event.acceptedPlayerIds].sort().join(',')}`,
                code: 'MATCH_READY' as const,
                message: `${event.acceptedPlayerIds.length} / ${event.playersRequired} players ready.`
              }
            case 'match_countdown':
              return event.secondsRemaining > 0
                ? {
                    id: `match-countdown:${event.matchId}:${event.secondsRemaining}`,
                    code: 'MATCH_COUNTDOWN' as const,
                    message: `Game server starts in ${event.secondsRemaining} second${event.secondsRemaining === 1 ? '' : 's'}.`
                  }
                : null
            case 'match_server_starting':
              return {
                id: `match-server-starting:${event.matchId}`,
                code: 'MATCH_SERVER' as const,
                message: 'Starting the game server…'
              }
            case 'match_connect':
              return {
                id: `match-connect:${event.matchId}:${event.host}:${event.port}`,
                code: 'MATCH_SERVER' as const,
                message: `Game server ready at ${event.host}:${event.port}.`
              }
            case 'match_cancelled':
              return {
                id: `match-cancelled:${event.matchId}`,
                code: 'MATCH_CANCELLED' as const,
                message: event.message
              }
            default:
              return null
          }
        })()
        if (notification) {
          const entry: PartyChatEvent = {
            type: 'party_chat_notification',
            partyId,
            ...notification,
            sentAt: new Date(serverClockNow()).toISOString()
          }
          set((state) => ({ chatEntries: appendChatEntry(state.chatEntries, entry) }))
        }
      }
      if (
        event.type === 'authenticated' ||
        event.type === 'party_invitation_received' ||
        event.type === 'party_updated' ||
        event.type === 'party_disbanded' ||
        event.type === 'match_finished'
      ) {
        void get().refresh()
      }
    })

    chatExpiryTimer = setInterval(() => {
      set((state) => ({
        globalChatEntries: recentGlobalChatEntries(state.globalChatEntries),
        languageChatEntries: recentGlobalChatEntries(state.languageChatEntries)
      }))
    }, 60_000)

    void get().refresh()
    void window.api.matchmaking.connect().catch((error: unknown) => {
      set({ error: readableError(error) })
    })
  },

  stop: () => {
    removePartyEventListener?.()
    removePartyEventListener = null
    removeDiscordJoinListener?.()
    removeDiscordJoinListener = null
    if (chatExpiryTimer) clearInterval(chatExpiryTimer)
    chatExpiryTimer = null
    const samePlayer =
      chatPlayerId !== null && useAuthStore.getState().session?.player.id === chatPlayerId
    if (!samePlayer) chatPlayerId = null
    set({
      chatEntries: [],
      chatDraft: '',
      chatSending: false,
      chatError: null,
      ...(samePlayer
        ? {}
        : { globalChatEntries: [], languageChatEntries: [], communityAnnouncement: null }),
      globalChatDraft: '',
      globalChatSending: false,
      globalChatError: null
    })
  },

  refresh: async () => {
    if (partyRefreshInFlight) {
      partyRefreshQueued = true
      return partyRefreshInFlight
    }
    if (get().status !== 'idle') return
    if (!get().party) set({ status: 'loading' })

    const operation = (async () => {
      try {
        if (MARKETING_LOBBY_ENABLED) {
          const player = useAuthStore.getState().session?.player
          if (!player) throw new Error('Sign in before opening the marketing lobby.')
          const { party, currentPlayerMember, chatEntries } = buildMarketingLobby(
            player,
            await window.api.skins.list()
          )
          useLobbyLoadoutStore
            .getState()
            .setPlayerModel(currentPlayerMember.lobbyPlayerModel ?? 'player/gign/gign.mdl')
          useLobbyLoadoutStore
            .getState()
            .setWeapon(
              currentPlayerMember.lobbyWeaponKey,
              currentPlayerMember.lobbyWeaponModelPath,
              currentPlayerMember.lobbyWeaponSkinId
            )
          set({
            party,
            invitations: [],
            chatEntries,
            chatTab: 'party',
            status: 'idle',
            error: null
          })
          return
        }
        do {
          partyRefreshQueued = false
          const [party, invitations] = await Promise.all([
            window.api.party.get(),
            window.api.party.getInvitations()
          ])
          set((state) => {
            const chatPartyId = state.chatEntries.at(-1)?.partyId
            return {
              party,
              invitations,
              status: state.status === 'loading' ? 'idle' : state.status,
              error: null,
              chatEntries: party && chatPartyId && chatPartyId !== party.id ? [] : state.chatEntries
            }
          })
        } while (partyRefreshQueued)
      } catch (error) {
        set((state) => ({
          status: state.status === 'loading' ? 'idle' : state.status,
          error: readableError(error)
        }))
      }
    })()

    partyRefreshInFlight = operation
    try {
      await operation
    } finally {
      if (partyRefreshInFlight === operation) partyRefreshInFlight = null
    }
  },

  setInviteUsername: (inviteUsername) => set({ inviteUsername, error: null, notice: null }),

  invite: async () => {
    if (MARKETING_LOBBY_ENABLED) {
      set({ notice: 'The marketing lobby is local-only.' })
      return
    }
    if (isMobileWeb()) {
      set({ error: MOBILE_PARTY_MESSAGE })
      return
    }
    const username = get().inviteUsername.trim()
    if (!/^[A-Za-z0-9_]{3,32}$/.test(username)) {
      set({ error: 'Enter a username with 3–32 letters, numbers, or underscores.' })
      return
    }

    set({ status: 'inviting', error: null, notice: null })
    try {
      const invitation = await window.api.party.invite(username)
      const [party, invitations] = await Promise.all([
        window.api.party.get(),
        window.api.party.getInvitations()
      ])
      set({
        party,
        invitations,
        inviteUsername: '',
        status: 'idle',
        notice: `Invitation sent to ${invitation.invitedPlayer.username}.`
      })
    } catch (error) {
      set({ status: 'idle', error: readableError(error) })
    }
  },

  invitePlayer: async (username) => {
    if (MARKETING_LOBBY_ENABLED) {
      set({ notice: 'The marketing lobby is local-only.' })
      return
    }
    if (isMobileWeb()) {
      set({ error: MOBILE_PARTY_MESSAGE })
      return
    }
    if (!/^[A-Za-z0-9_]{3,32}$/.test(username)) {
      set({ error: 'That friend has an invalid username.' })
      return
    }
    set({ status: 'inviting', error: null, notice: null })
    try {
      const invitation = await window.api.party.invite(username)
      const party = await window.api.party.get()
      set({
        party,
        status: 'idle',
        notice: `Party invitation sent to ${invitation.invitedPlayer.username}.`
      })
    } catch (error) {
      set({ status: 'idle', error: readableError(error) })
    }
  },

  respond: async (invitationId, decision) => {
    if (MARKETING_LOBBY_ENABLED) {
      set({ notice: 'The marketing lobby is local-only.' })
      return
    }
    if (decision === 'accept' && isMobileWeb()) {
      set({ error: MOBILE_PARTY_MESSAGE })
      return
    }
    set({ status: 'responding', error: null, notice: null })
    try {
      await window.api.party.respond(invitationId, decision)
      const [party, invitations] = await Promise.all([
        window.api.party.get(),
        window.api.party.getInvitations()
      ])
      set({
        party,
        invitations,
        status: 'idle',
        notice: decision === 'accept' ? 'Party invitation accepted.' : 'Party invitation declined.'
      })
    } catch (error) {
      set({ status: 'idle', error: readableError(error) })
    }
  },

  leave: async () => {
    if (MARKETING_LOBBY_ENABLED) {
      set({ notice: 'The marketing lobby is local-only.' })
      return
    }
    set({ status: 'leaving', error: null, notice: null })
    try {
      const result = await window.api.party.leave()
      set({
        party: null,
        chatDraft: '',
        status: 'idle',
        notice: result.disbanded ? 'Party disbanded.' : 'You left the party.'
      })
    } catch (error) {
      set({ status: 'idle', error: readableError(error) })
    }
  },

  setChatDraft: (chatDraft) => set({ chatDraft: chatDraft.slice(0, 300), chatError: null }),

  sendChat: async () => {
    if (MARKETING_LOBBY_ENABLED) {
      const message = get().chatDraft.trim()
      const player = useAuthStore.getState().session?.player
      const party = get().party
      if (!message || !player || !party) return
      const entry: PartyChatEvent = {
        type: 'party_chat_message',
        id: `marketing-chat-local-${Date.now()}`,
        partyId: party.id,
        sender: { id: player.id, username: player.username },
        message,
        sentAt: new Date(serverClockNow()).toISOString()
      }
      set((state) => ({
        chatEntries: appendChatEntry(state.chatEntries, entry),
        chatDraft: '',
        chatError: null
      }))
      return
    }
    const message = get().chatDraft.trim()
    if (!message || get().chatSending) return
    set({ chatSending: true, chatError: null })
    try {
      await window.api.party.sendMessage(message)
      set({ chatDraft: '', chatSending: false })
    } catch (error) {
      set({ chatSending: false, chatError: readableError(error) })
    }
  },

  clearChat: () => set({ chatEntries: [], chatDraft: '', chatError: null }),

  // Older surfaces may still request the retired public tab. Keep them in the
  // regional/language room; community chat is the shared public channel.
  setChatTab: (chatTab) =>
    set({ chatTab, chatTabChosen: true }),
  preferCommunityChat: () => {
    const state = get()
    if (state.communityChatDefaultApplied) return
    set({
      communityChatDefaultApplied: true,
      ...(!state.chatTabChosen && state.chatTab === 'language' ? { chatTab: 'community' } : {})
    })
  },

  setGlobalChatDraft: (globalChatDraft) =>
    set({ globalChatDraft: globalChatDraft.slice(0, 300), globalChatError: null }),

  setLanguageChatDraft: (languageChatDraft) =>
    set({ languageChatDraft: languageChatDraft.slice(0, 300), languageChatError: null }),

  setGlobalChatLanguage: async (language) => {
    if (language === get().globalChatLanguage) return
    set({
      globalChatLanguage: language,
      languageChatEntries: [],
      languageChatDraft: '',
      languageChatError: null
    })
    try {
      await window.api.party.setGlobalChatLanguage(language)
    } catch (error) {
      set({ languageChatError: readableError(error) })
    }
  },

  sendGlobalChat: async () => {
    const message = get().globalChatDraft.trim()
    if (!message || get().globalChatSending) return
    set({ globalChatSending: true, globalChatError: null })
    try {
      await window.api.party.sendGlobalMessage(message, 'global')
      set({ globalChatDraft: '', globalChatSending: false })
    } catch (error) {
      set({ globalChatSending: false, globalChatError: readableError(error) })
    }
  },

  maybeShowCommunityAnnouncement: () => {
    const playerId = useAuthStore.getState().session?.player.id
    const socialLinks = resolveCommunityLinks(usePartnerBrandingStore.getState().branding).filter(
      (link) => link.label !== 'Ko-fi'
    )
    if (!playerId || socialLinks.length === 0) return
    const now = Date.now()
    const previous = readCommunityAnnouncementState(playerId)
    if (
      previous &&
      now >= previous.shownAt &&
      now - previous.shownAt < COMMUNITY_ANNOUNCEMENT_COOLDOWN_MS
    )
      return
    const index = previous
      ? (previous.index + 1) % socialLinks.length
      : Math.floor(Math.random() * socialLinks.length)
    const link = socialLinks[index]
    if (!link) return
    writeCommunityAnnouncementState(playerId, { shownAt: now, index })
    set({
      communityAnnouncement: {
        id: `community:${now}:${index}`,
        label: link.label,
        href: link.href,
        sentAt: new Date(now).toISOString()
      }
    })
  },

  sendLanguageChat: async () => {
    const message = get().languageChatDraft.trim()
    if (!message || get().languageChatSending) return
    set({ languageChatSending: true, languageChatError: null })
    try {
      await window.api.party.sendGlobalMessage(message, 'language')
      set({ languageChatDraft: '', languageChatSending: false })
    } catch (error) {
      set({ languageChatSending: false, languageChatError: readableError(error) })
    }
  },

  reset: () => {
    get().stop()
    chatPlayerId = null
    set({
      party: null,
      invitations: [],
      inviteUsername: '',
      status: 'idle',
      error: null,
      notice: null,
      chatEntries: [],
      chatDraft: '',
      chatSending: false,
      chatError: null,
      chatTab: 'language',
      chatTabChosen: false,
      communityChatDefaultApplied: false,
      globalChatEntries: [],
      communityAnnouncement: null,
      languageChatEntries: [],
      globalChatLanguage: 'en',
      globalChatDraft: '',
      globalChatSending: false,
      globalChatError: null,
      languageChatDraft: '',
      languageChatSending: false,
      languageChatError: null
    })
  }
}))
