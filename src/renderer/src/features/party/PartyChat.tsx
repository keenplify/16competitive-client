import { hostedCommunityBrand } from '../partner-branding/partner-identity'
import { usePartnerBrandingStore } from "../partner-branding/partner-branding.store"
import { createPortal } from 'react-dom'
import { ChatAnnouncements } from '../chat/ChatAnnouncements'
import { ChatCommandPopover } from '../chat/ChatCommandPopover'
import { isChatCommand, useChatCommandsStore } from '../chat/chat-commands.store'
import { ChatMessageRow } from './ChatMessageRow'
import { useCommunityChatStore } from '../partner-branding/community-chat.store'
import { communityText } from '../partner-branding/community-copy'
import { MessageSquare, UserPlus, X } from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type JSX,
  type MouseEvent
} from 'react'
import { twMerge } from 'tailwind-merge'
import { CommunitySocialIcon } from '../../components/ui/CommunitySocialIcon'
import { Button } from '../../components/ui/Button'
import { useDismissibleMenu } from '../../components/ui/use-dismissible-menu'
import { useAuthStore } from '../auth/auth.store'
import { useFriendChatStore } from '../friends/friend-chat.store'
import { useFriendsStore } from '../friends/friends.store'
import { SUPPORTED_LANGUAGES, translate, useLanguageStore } from '../i18n/i18n'
import { useCustomGamesStore } from '../matchmaking/custom-games.store'
import { useNavigationStore } from '../navigation/navigation.store'
import { useWindowFocusStore } from '../navigation/window-focus.store'
import { usePartyStore, type ChatTab } from './party.store'
import { isMobileWeb } from '../../web-runtime'

// Matches the backend's contributors/default-community.ts platform fallback.
const PLATFORM_COMMUNITY_ID = '57653b74-0b2d-48a3-b3ae-83f3780f94a3'

interface ChatSender {
  id: string
  username: string
}

interface MinimizedChatPing {
  kind: 'party' | 'friend'
  friendId?: string
  title: string
  preview: string
  count: number
}

export function PartyChat(): JSX.Element {
  const commandPending = useChatCommandsStore((state) => state.pending)
  const activeSurface = useWindowFocusStore((state) => state.activeSurface)
  const activate = useWindowFocusStore((state) => state.activate)
  const playerId = useAuthStore((state) => state.session?.player.id)
  const party = usePartyStore((state) => state.party)
  const partyEntries = usePartyStore((state) => state.chatEntries)
  const partyDraft = usePartyStore((state) => state.chatDraft)
  const partySending = usePartyStore((state) => state.chatSending)
  const partyError = usePartyStore((state) => state.chatError)
  const brand = usePartnerBrandingStore(state => state.branding ?? state.joinedBranding)
  const pendingHostBrand = !brand && hostedCommunityBrand()
  const hideLanguage = brand?.hideLanguageChat || Boolean(pendingHostBrand)
  const hideGlobal = brand?.hideGlobalChat || Boolean(pendingHostBrand)
  const selectedTab = usePartyStore((state) => state.chatTab)
  const globalEntries = usePartyStore((state) => state.globalChatEntries)
  const communityAnnouncement = usePartyStore((state) => state.communityAnnouncement)
  const maybeShowCommunityAnnouncement = usePartyStore(
    (state) => state.maybeShowCommunityAnnouncement
  )
  const page = useNavigationStore((state) => state.page)
  const playView = useCustomGamesStore((state) => state.playView)
  const languageEntries = usePartyStore((state) => state.languageChatEntries)
  const globalChatLanguage = usePartyStore((state) => state.globalChatLanguage)
  const globalDraft = usePartyStore((state) => state.globalChatDraft)
  const globalSending = usePartyStore((state) => state.globalChatSending)
  const globalError = usePartyStore((state) => state.globalChatError)
  const languageDraft = usePartyStore((state) => state.languageChatDraft)
  const languageSending = usePartyStore((state) => state.languageChatSending)
  const languageError = usePartyStore((state) => state.languageChatError)
  const setPartyDraft = usePartyStore((state) => state.setChatDraft)
  const sendPartyChat = usePartyStore((state) => state.sendChat)
  const clearPartyChat = usePartyStore((state) => state.clearChat)
  const setChatTab = usePartyStore((state) => state.setChatTab)
  const setGlobalDraft = usePartyStore((state) => state.setGlobalChatDraft)
  const setLanguageDraft = usePartyStore((state) => state.setLanguageChatDraft)
  const setGlobalChatLanguage = usePartyStore((state) => state.setGlobalChatLanguage)
  const sendGlobalChat = usePartyStore((state) => state.sendGlobalChat)
  const sendLanguageChat = usePartyStore((state) => state.sendLanguageChat)
  const language = useLanguageStore((state) => state.language)
  const communityId = useCommunityChatStore((state) => state.communityId)
  const communityName = useCommunityChatStore((state) => state.name)
  const communityMessages = useCommunityChatStore((state) => state.messages)
  const communityDraft = useCommunityChatStore((state) => state.draft)
  const communitySending = useCommunityChatStore((state) => state.sending)
  const communityError = useCommunityChatStore((state) => state.error)
  const loadCommunity = useCommunityChatStore((state) => state.load)
  const setCommunityDraft = useCommunityChatStore((state) => state.setDraft)
  const sendCommunity = useCommunityChatStore((state) => state.send)
  const communityChatHidden = useCommunityChatStore((state) => state.chatHidden)
  const hasCommunity = Boolean(communityId && communityName?.trim() && !communityChatHidden && !pendingHostBrand && (!brand?.communityBrandOnly || communityId === brand.partnerId))
  const communityLabel = communityName || communityText(language, 'community')
  const communityTab = hasCommunity ? [{ id: 'community' as const, label: communityLabel }] : []
  const communityFirst = hasCommunity && communityId !== PLATFORM_COMMUNITY_ID
  const preferCommunityChat = usePartyStore((state) => state.preferCommunityChat)

  useEffect(() => {
    if (communityFirst) preferCommunityChat()
  }, [communityFirst, preferCommunityChat])

  const room = useCustomGamesStore((state) => state.currentRoom)
  const fallbackTab = hasCommunity ? 'community'
    : !hideLanguage ? 'language'
    : !hideGlobal ? 'global'
    : party ? 'party'
    : room ? 'room' : null
  const chatTab = (selectedTab === 'language' && hideLanguage) ||
    (selectedTab === 'global' && hideGlobal) || (selectedTab === 'community' && !hasCommunity) ||
    (selectedTab === 'party' && !party) || (selectedTab === 'room' && !room) ? fallbackTab : selectedTab
  const roomId = room?.id
  const roomHostApiUrl = room?.hostApiUrl
  const roomChatId = useCustomGamesStore((state) => state.chatRoomId)
  const roomEntries = useCustomGamesStore((state) => state.chatEntries)
  const roomDraft = useCustomGamesStore((state) => state.chatDraft)
  const roomSending = useCustomGamesStore((state) => state.chatSending)
  const roomError = useCustomGamesStore((state) => state.chatError)
  const setRoomDraft = useCustomGamesStore((state) => state.setChatDraft)
  const sendRoomChat = useCustomGamesStore((state) => state.sendChat)
  const refreshRoomChat = useCustomGamesStore((state) => state.refreshChat)

  const openFriendIds = useFriendChatStore((state) => state.openFriendIds)
  const activeFriendId = useFriendChatStore((state) => state.activeFriendId)
  const conversations = useFriendChatStore((state) => state.conversations)
  const startFriendChat = useFriendChatStore((state) => state.start)
  const stopFriendChat = useFriendChatStore((state) => state.stop)
  const selectFriendChat = useFriendChatStore((state) => state.select)
  const closeFriendChat = useFriendChatStore((state) => state.close)
  const setFriendDraft = useFriendChatStore((state) => state.setDraft)
  const sendFriendChat = useFriendChatStore((state) => state.send)

  const requestFriend = useFriendsStore((state) => state.request)
  const actingPlayerId = useFriendsStore((state) => state.actingPlayerId)
  const feedRef = useRef<HTMLDivElement>(null)
  const followLatestRef = useRef(true)
  const inputRef = useRef<HTMLInputElement>(null)
  const playerMenuRef = useRef<HTMLDivElement>(null)
  const seenPartyMessageIdsRef = useRef<Set<string> | null>(null)
  const seenFriendMessageIdsRef = useRef<Set<string> | null>(null)
  const previousRoomIdRef = useRef<string | null>(null)
  const [playerMenu, setPlayerMenu] = useState<{
    player: ChatSender
    x: number
    y: number
  } | null>(null)
  useDismissibleMenu(Boolean(playerMenu), playerMenuRef, () => setPlayerMenu(null))
  const chatDock = useCustomGamesStore((state) => state.chatDock)
  // On a phone the open chat would cover most of the page.
  const [floatingOpen, setChatOpen] = useState(() => !isMobileWeb())
  const chatOpen = Boolean(chatDock) || floatingOpen
  const [minimizedPing, setMinimizedPing] = useState<MinimizedChatPing | null>(null)
  const chatVisible =
    Boolean(chatDock) ||
    page === 'lobby' ||
    (page === 'play' && playView === 'custom' && Boolean(room))

  const friendConversation = activeFriendId ? conversations[activeFriendId] : undefined
  const globalLanguageLabel =
    SUPPORTED_LANGUAGES.find(({ code }) => code === globalChatLanguage)?.label ??
    globalChatLanguage.toUpperCase()
  const globalFeed = [
    ...globalEntries.map((entry) => ({ kind: 'message' as const, sentAt: entry.sentAt, entry })),
    ...(communityAnnouncement
      ? [
          {
            kind: 'announcement' as const,
            sentAt: communityAnnouncement.sentAt,
            entry: communityAnnouncement
          }
        ]
      : [])
  ].sort((left, right) => left.sentAt.localeCompare(right.sentAt))

  useEffect(() => {
    if (!playerId) return
    void loadCommunity()
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadCommunity()
    }, 15000)
    return () => window.clearInterval(timer)
  }, [playerId, loadCommunity])
  useEffect(() => {
    if (!playerId || chatTab !== 'community' || !chatOpen) return
    void loadCommunity()
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadCommunity()
    }, 3000)
    return () => window.clearInterval(timer)
  }, [playerId, chatTab, chatOpen, loadCommunity])
  useEffect(() => {
    startFriendChat()
    return stopFriendChat
  }, [startFriendChat, stopFriendChat])

  useEffect(() => {
    void setGlobalChatLanguage(language)
  }, [language, setGlobalChatLanguage])

  useEffect(() => {
    if (page === 'lobby' && !brand?.communityBrandOnly && !brand?.hideGlobalChat) maybeShowCommunityAnnouncement()
  }, [page, maybeShowCommunityAnnouncement, brand])

  useEffect(() => {
    const previousRoomId = previousRoomIdRef.current
    if (!room && usePartyStore.getState().chatTab === 'room')
      setChatTab(party ? 'party' : 'language')
    if (room?.id === previousRoomId) return
    previousRoomIdRef.current = room?.id ?? null
    if (room) setChatTab('room')
  }, [room, party, setChatTab])

  useEffect(() => {
    if (!roomId) return
    void refreshRoomChat()
    const timer = window.setInterval(() => void refreshRoomChat(), 2_000)
    return () => window.clearInterval(timer)
  }, [roomId, roomHostApiUrl, refreshRoomChat])

  useEffect(() => {
    const messages = partyEntries.filter(
      (entry): entry is Extract<(typeof partyEntries)[number], { type: 'party_chat_message' }> =>
        entry.type === 'party_chat_message'
    )
    const currentIds = new Set(messages.map((entry) => entry.id))
    const seen = seenPartyMessageIdsRef.current
    if (!seen) {
      seenPartyMessageIdsRef.current = currentIds
      return
    }

    const incoming = messages.filter((entry) => !seen.has(entry.id) && entry.sender.id !== playerId)
    seenPartyMessageIdsRef.current = currentIds

    if (!chatOpen && incoming.length > 0) {
      const latest = incoming[incoming.length - 1]
      setMinimizedPing((current) => ({
        kind: 'party',
        title: `Party • ${latest.sender.username}`,
        preview: latest.message,
        count: (current?.count ?? 0) + incoming.length
      }))
    }
  }, [chatOpen, partyEntries, playerId])

  useEffect(() => {
    const messages = Object.entries(conversations).flatMap(([friendId, conversation]) =>
      conversation.messages.map((message) => ({
        friendId,
        friendUsername: conversation.friend.username,
        message
      }))
    )
    const currentIds = new Set(messages.map(({ message }) => message.id))
    const seen = seenFriendMessageIdsRef.current
    if (!seen) {
      seenFriendMessageIdsRef.current = currentIds
      return
    }

    const incoming = messages.filter(
      ({ message }) =>
        !seen.has(message.id) &&
        message.recipientPlayerId === playerId &&
        message.sender.id !== playerId
    )
    seenFriendMessageIdsRef.current = currentIds

    if (!chatOpen && incoming.length > 0) {
      const latest = [...incoming].sort(
        (left, right) => Date.parse(left.message.sentAt) - Date.parse(right.message.sentAt)
      )[incoming.length - 1]
      setMinimizedPing((current) => ({
        kind: 'friend',
        friendId: latest.friendId,
        title: `Private • ${latest.friendUsername}`,
        preview: latest.message.message,
        count: (current?.count ?? 0) + incoming.length
      }))
    }
  }, [chatOpen, conversations, playerId])

  // Reopening the panel or changing conversations starts at the latest message.
  // Layout effects run after the visible feed mounts, before it is painted.
  useLayoutEffect(() => {
    if (!chatOpen || !chatVisible) return
    followLatestRef.current = true
    const feed = feedRef.current
    if (feed) feed.scrollTop = feed.scrollHeight
  }, [
    chatOpen,
    chatVisible,
    chatDock,
    activeFriendId,
    chatTab,
    globalChatLanguage,
    roomId,
    communityId
  ])

  useLayoutEffect(() => {
    const feed = feedRef.current
    if (feed && followLatestRef.current) feed.scrollTop = feed.scrollHeight
  }, [
    friendConversation?.messages,
    partyEntries,
    roomEntries,
    globalEntries,
    communityAnnouncement,
    languageEntries,
    communityMessages
  ])

  useEffect(() => {
    if (!activeFriendId) return
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus())
    return () => window.cancelAnimationFrame(frame)
  }, [activeFriendId])

  const selectBaseTab = (tab: ChatTab): void => {
    setChatTab(tab)
    useFriendChatStore.setState({ activeFriendId: null })
  }

  const openChat = (): void => {
    activate('chat')
    setMinimizedPing(null)
    setChatOpen(true)
  }

  const openMinimizedPing = (): void => {
    activate('chat')
    const ping = minimizedPing
    setChatOpen(true)
    if (!ping) return
    if (ping.kind === 'party') {
      selectBaseTab('party')
    } else if (ping.friendId) {
      selectFriendChat(ping.friendId)
    }
    setMinimizedPing(null)
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (isChatCommand(draft)) {
      const originalDraft = draft
      const sourceFriendId = activeFriendId
      const sourceTab = chatTab
      void useChatCommandsStore
        .getState()
        .send(draft)
        .then((sent) => {
          if (!sent) return
          // Preserve a newer draft typed while the request was in flight.
          if (sourceFriendId) {
            if (
              useFriendChatStore.getState().conversations[sourceFriendId]?.draft === originalDraft
            )
              setFriendDraft(sourceFriendId, '')
          } else if (sourceTab === 'community') {
            if (useCommunityChatStore.getState().draft === originalDraft) setCommunityDraft('')
          } else if (sourceTab === 'room') {
            if (useCustomGamesStore.getState().chatDraft === originalDraft) setRoomDraft('')
          } else {
            const state = usePartyStore.getState()
            if (sourceTab === 'party' && state.chatDraft === originalDraft) setPartyDraft('')
            else if (sourceTab === 'language' && state.languageChatDraft === originalDraft)
              setLanguageDraft('')
            else if (sourceTab === 'global' && state.globalChatDraft === originalDraft)
              setGlobalDraft('')
          }
        })
      return
    }
    if (activeFriendId) {
      void sendFriendChat(activeFriendId)
      return
    }
    if (chatTab === 'room') void sendRoomChat()
    else if (chatTab === 'party') void sendPartyChat()
    else if (chatTab === 'community') void sendCommunity()
    else if (chatTab === 'language') void sendLanguageChat()
    else void sendGlobalChat()
  }

  const showPlayerMenu = (event: MouseEvent<HTMLSpanElement>, player: ChatSender): void => {
    if (player.id === playerId || player.id.startsWith('discord:')) return
    event.preventDefault()
    setPlayerMenu({ player, x: event.clientX, y: event.clientY })
  }

  const sendFriendRequest = (): void => {
    if (!playerMenu) return
    const { id } = playerMenu.player
    setPlayerMenu(null)
    void requestFriend(id)
  }

  const draft =
    !activeFriendId && chatTab === 'community'
      ? communityDraft
      : activeFriendId
        ? (friendConversation?.draft ?? '')
        : chatTab === 'room'
          ? roomDraft
          : chatTab === 'party'
            ? partyDraft
            : chatTab === 'language'
              ? languageDraft
              : globalDraft
  const setDraft = (value: string): void => {
    if (activeFriendId) {
      setFriendDraft(activeFriendId, value)
    } else if (chatTab === 'room') {
      setRoomDraft(value)
    } else if (chatTab === 'party') {
      setPartyDraft(value)
    } else if (chatTab === 'community') {
      setCommunityDraft(value)
    } else if (chatTab === 'language') {
      setLanguageDraft(value)
    } else {
      setGlobalDraft(value)
    }
  }

  const sending =
    !activeFriendId && chatTab === 'community'
      ? communitySending
      : activeFriendId
        ? Boolean(friendConversation?.sending)
        : chatTab === 'room'
          ? roomSending
          : chatTab === 'party'
            ? partySending
            : chatTab === 'language'
              ? languageSending
              : globalSending
  const error =
    !activeFriendId && chatTab === 'community'
      ? communityError
        ? communityText(language, communityError)
        : null
      : activeFriendId
        ? friendConversation?.error
        : chatTab === 'room'
          ? roomError === 'load'
            ? translate(language, 'chat.roomLoadError')
            : roomError === 'send'
              ? translate(language, 'chat.roomSendError')
              : null
          : chatTab === 'party'
            ? partyError
            : chatTab === 'language'
              ? languageError
              : globalError
  const canSend =
    !activeFriendId && !chatTab ? false : !activeFriendId && chatTab === 'community'
      ? Boolean(communityId)
      : activeFriendId
        ? Boolean(friendConversation)
        : chatTab === 'room'
          ? Boolean(room)
          : chatTab !== 'party' || Boolean(party)

  useEffect(() => {
    if (!chatVisible || !chatOpen || !canSend) return

    const focusChatOnTyping = (event: globalThis.KeyboardEvent): void => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey ||
        event.key.length !== 1 ||
        !inputRef.current ||
        document.querySelector('[role="dialog"], [aria-modal="true"], dialog[open]')
      )
        return

      const target = event.target
      if (
        target instanceof Element &&
        target.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="slider"], [role="spinbutton"], [role="menu"]'
        )
      )
        return

      // Buttons and chat tabs retain focus after a click. Let ordinary
      // typing reach chat, but keep Space available to activate those controls.
      if (
        target instanceof Element &&
        target.closest('button, a, summary, [role="button"], [role="tab"]') &&
        event.key === ' '
      )
        return

      event.preventDefault()
      if (!chatDock) activate('chat')
      inputRef.current.focus()
      const nextDraft = `${draft}${event.key}`
      if (activeFriendId) setFriendDraft(activeFriendId, nextDraft)
      else if (chatTab === 'room') setRoomDraft(nextDraft)
      else if (chatTab === 'party') setPartyDraft(nextDraft)
      else if (chatTab === 'community') setCommunityDraft(nextDraft)
      else if (chatTab === 'language') setLanguageDraft(nextDraft)
      else setGlobalDraft(nextDraft)
    }

    window.addEventListener('keydown', focusChatOnTyping)
    return () => window.removeEventListener('keydown', focusChatOnTyping)
  }, [
    activate,
    activeFriendId,
    canSend,
    chatDock,
    chatOpen,
    chatTab,
    chatVisible,
    draft,
    setCommunityDraft,
    setFriendDraft,
    setGlobalDraft,
    setLanguageDraft,
    setPartyDraft,
    setRoomDraft
  ])
  const placeholder =
    !activeFriendId && chatTab === 'community'
      ? communityText(language, 'chatPlaceholder', { community: communityLabel })
      : activeFriendId
        ? `Message ${friendConversation?.friend.username ?? 'friend'}`
        : chatTab === 'room'
          ? translate(language, 'chat.roomPlaceholder')
          : chatTab === 'party'
            ? communityText(language, 'chatPlaceholder', {
                community: communityText(language, 'party')
              })
            : chatTab === 'language'
              ? communityText(language, 'chatPlaceholder', { community: globalLanguageLabel })
              : communityText(language, 'chatPlaceholder', {
                  community: communityText(language, 'global')
                })
  const messageLabel =
    !activeFriendId && chatTab === 'community'
      ? communityText(language, 'chatLabel', { community: communityLabel })
      : activeFriendId
        ? `Private message to ${friendConversation?.friend.username ?? 'friend'}`
        : chatTab === 'room'
          ? translate(language, 'chat.roomMessageLabel')
          : chatTab === 'party'
            ? 'Party message'
            : chatTab === 'language'
              ? `${globalLanguageLabel} chat message`
              : 'Global chat message'

  if (!chatVisible || (!chatTab && !activeFriendId)) return <></>

  const content = (
    <>
      {!chatOpen && minimizedPing && (
        <button
          type="button"
          className="lobby-chat-launcher fixed bottom-16 left-4 z-[21] w-[min(20rem,calc(100%-2rem))] border border-sky-400/40 bg-black/90 p-3 text-left text-white shadow-2xl backdrop-blur-md transition hover:border-sky-300/70 hover:bg-neutral-950"
          onClick={openMinimizedPing}
          aria-label={`Open ${minimizedPing.title}`}
        >
          <div className="flex items-center gap-2">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-sky-300 opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-sky-300" />
            </span>
            <span className="min-w-0 flex-1 truncate text-xs font-semibold tracking-wide text-sky-200 uppercase">
              {minimizedPing.title}
            </span>
            {minimizedPing.count > 1 && (
              <span className="bg-sky-400 px-1.5 py-0.5 text-[10px] font-bold text-neutral-950">
                {minimizedPing.count > 99 ? '99+' : minimizedPing.count}
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-xs text-neutral-300">{minimizedPing.preview}</p>
        </button>
      )}
      {!chatOpen && (
        <button
          type="button"
          className="lobby-chat-launcher fixed bottom-4 left-4 z-[21] flex h-10 items-center gap-2 border border-white/20 bg-black/75 px-3 text-xs font-semibold tracking-wide text-white uppercase shadow-2xl backdrop-blur-sm transition hover:bg-neutral-900"
          onClick={openChat}
          aria-label="Open chat"
        >
          <span className="relative">
            <MessageSquare className="size-4 text-sky-300" aria-hidden="true" />
            {minimizedPing && (
              <span className="absolute -top-2 -right-2 grid min-w-4 place-items-center bg-sky-400 px-1 text-[9px] leading-4 font-bold text-neutral-950">
                {minimizedPing.count > 9 ? '9+' : minimizedPing.count}
              </span>
            )}
          </span>
          Chat
        </button>
      )}
      {chatOpen && (
        <aside
          // On a phone the open chat takes the whole screen: there is no room to read beside it.
          className={`lobby-chat-panel fixed flex flex-col overflow-hidden border border-white/20 text-white shadow-2xl backdrop-blur-sm ${isMobileWeb() && !chatDock ? 'inset-0 z-[60] bg-neutral-950/95' : 'bottom-4 left-4 z-[21] h-72 w-[calc(100%-2rem)] max-w-lg bg-black/75'}`}
          data-active={activeSurface === 'chat'}
          onPointerDownCapture={() => !chatDock && activate('chat')}
          onFocusCapture={() => !chatDock && activate('chat')}
        >
          <div className="shrink-0 border-b border-white/15 bg-black/50">
            <div className="flex min-w-0">
              <div
                className="flex min-w-0 flex-1 overflow-x-auto"
                role="tablist"
                aria-label={
                  room ? translate(language, 'chat.roomTabsLabel') : 'Public and party chat'
                }
              >
                {[
                  ...(communityFirst ? communityTab : []),
                  ...(room
                    ? [{ id: 'room' as const, label: translate(language, 'chat.roomTab') }]
                    : []),
                  ...(party
                    ? [{ id: 'party' as const, label: communityText(language, 'party') }]
                    : []),
                  ...(!hideGlobal ? [{ id: 'global' as const, label: communityText(language, 'global') }] : []),
                  ...(!hideLanguage ? [{ id: 'language' as const, label: globalLanguageLabel }] : []),
                  ...(!communityFirst ? communityTab : [])
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={!activeFriendId && chatTab === tab.id}
                    title={tab.label}
                    className={twMerge(
                      'h-9 min-w-16 flex-1 border-b-2 border-transparent px-2 text-xs font-semibold tracking-wide text-neutral-500 uppercase transition hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-400',
                      !activeFriendId && chatTab === tab.id && 'border-sky-400 text-white'
                    )}
                    onClick={() => selectBaseTab(tab.id)}
                  >
                    <span className="block truncate">{tab.label}</span>
                  </button>
                ))}
              </div>
              {!chatDock && (
                <button
                  type="button"
                  className="grid size-9 shrink-0 place-items-center text-neutral-500 transition hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-400"
                  onClick={() => setChatOpen(false)}
                  aria-label="Close chat"
                  title="Close chat"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              )}
            </div>
            {openFriendIds.length > 0 && (
              <div
                className="flex min-w-0 overflow-x-auto border-t border-white/10 bg-black/20"
                role="tablist"
                aria-label="Private chats"
              >
                {openFriendIds.map((friendId) => {
                  const conversation = conversations[friendId]
                  if (!conversation) return null
                  return (
                    <button
                      key={friendId}
                      type="button"
                      role="tab"
                      aria-selected={activeFriendId === friendId}
                      className={twMerge(
                        'group flex h-9 max-w-40 shrink-0 items-center gap-2 border-b-2 border-transparent px-3 text-xs font-semibold text-neutral-500 transition hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-400',
                        activeFriendId === friendId && 'border-sky-400 text-white'
                      )}
                      onClick={() => selectFriendChat(friendId)}
                    >
                      <span className="truncate">{conversation.friend.username}</span>
                      {conversation.unread > 0 && (
                        <span className="flex min-w-4 items-center justify-center bg-sky-400 px-1 text-[9px] font-bold text-neutral-950">
                          {conversation.unread > 9 ? '9+' : conversation.unread}
                        </span>
                      )}
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={`Close chat with ${conversation.friend.username}`}
                        className="  px-1 text-neutral-600 hover:bg-white/10 hover:text-white"
                        onClick={(event) => {
                          event.stopPropagation()
                          closeFriendChat(friendId)
                        }}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' && event.key !== ' ') return
                          event.preventDefault()
                          event.stopPropagation()
                          closeFriendChat(friendId)
                        }}
                      >
                        ×
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <div
            ref={feedRef}
            onScroll={(event) => {
              const feed = event.currentTarget
              followLatestRef.current = feed.scrollHeight - feed.clientHeight - feed.scrollTop <= 32
            }}
            className="flex-1 space-y-1 overflow-y-auto px-3 py-2 font-sans text-xs leading-relaxed"
            role="log"
            aria-live="polite"
            aria-label={
              !activeFriendId && chatTab === 'community'
                ? communityText(language, 'chatLabel', { community: communityLabel })
                : activeFriendId
                  ? `Private messages with ${friendConversation?.friend.username ?? 'friend'}`
                  : chatTab === 'party'
                    ? 'Party messages'
                    : chatTab === 'room'
                      ? translate(language, 'chat.roomMessagesLabel')
                      : chatTab === 'language'
                        ? `${globalLanguageLabel} chat messages`
                        : 'Global chat messages'
            }
          >
            {activeFriendId ? (
              <>
                {friendConversation?.loading && (
                  <p className="text-neutral-500">Loading recent messages…</p>
                )}
                {!friendConversation?.loading && friendConversation?.messages.length === 0 && (
                  <p className="text-neutral-500">
                    No recent messages with {friendConversation.friend.username}. Say hello.
                  </p>
                )}
                {friendConversation?.messages.map((entry, index) => (
                  <ChatMessageRow
                    key={entry.id}
                    className="break-words"
                    sentAt={entry.sentAt}
                    previousSentAt={friendConversation?.messages[index - 1]?.sentAt}
                    language={language}
                  >
                    <span className="text-cyan-300">[Private] </span>
                    <span
                      className={entry.sender.id === playerId ? 'text-amber-300' : 'text-white'}
                    >
                      {entry.sender.username}
                    </span>
                    <span className="text-neutral-400">: </span>
                    <span className="text-neutral-100">{entry.message}</span>
                  </ChatMessageRow>
                ))}
              </>
            ) : chatTab === 'room' ? (
              <>
                {roomChatId === room?.id && roomEntries.length === 0 && (
                  <p className="text-neutral-500">{translate(language, 'chat.roomEmpty')}</p>
                )}
                {roomChatId === room?.id &&
                  roomEntries.map((entry, index) =>
                    entry.event ? (
                      <ChatMessageRow
                        key={entry.id}
                        className="break-words text-emerald-300"
                        sentAt={entry.sentAt}
                        previousSentAt={roomEntries[index - 1]?.sentAt}
                        language={language}
                      >
                        {translate(
                          language,
                          entry.event === 'member_joined' ? 'chat.roomJoined' : 'chat.roomLeft',
                          { name: entry.sender.username }
                        )}
                      </ChatMessageRow>
                    ) : (
                      <ChatMessageRow
                        key={entry.id}
                        className="break-words"
                        sentAt={entry.sentAt}
                        previousSentAt={roomEntries[index - 1]?.sentAt}
                        language={language}
                      >
                        <span className="text-emerald-300">
                          [{translate(language, 'chat.roomTab')}]{' '}
                        </span>
                        <span
                          className={entry.sender.id === playerId ? 'text-amber-300' : 'text-white'}
                        >
                          {entry.sender.username}
                        </span>
                        <span className="text-neutral-400">: </span>
                        <span className="text-neutral-100">{entry.message}</span>
                      </ChatMessageRow>
                    )
                  )}
              </>
            ) : chatTab === 'party' ? (
              <>
                {partyEntries.length === 0 && (
                  <p className="text-neutral-500">
                    {party
                      ? 'Party messages and status updates appear here.'
                      : 'Join or create a party to use party chat.'}
                  </p>
                )}
                {partyEntries.map((entry, index) =>
                  entry.type === 'party_chat_notification' ? (
                    <ChatMessageRow
                      key={entry.id}
                      className="text-emerald-300"
                      sentAt={entry.sentAt}
                      previousSentAt={partyEntries[index - 1]?.sentAt}
                      language={language}
                    >
                      {entry.message}
                    </ChatMessageRow>
                  ) : (
                    <ChatMessageRow
                      key={entry.id}
                      className="break-words"
                      sentAt={entry.sentAt}
                      previousSentAt={partyEntries[index - 1]?.sentAt}
                      language={language}
                    >
                      <span className="text-sky-300">[Party] </span>
                      <span
                        className={twMerge(
                          entry.sender.id === playerId
                            ? 'text-amber-300'
                            : 'cursor-context-menu text-white transition hover:text-sky-300 hover:underline'
                        )}
                        title={
                          entry.sender.id === playerId ? undefined : 'Right-click to add friend'
                        }
                        onContextMenu={(event) => showPlayerMenu(event, entry.sender)}
                      >
                        {entry.sender.username}
                      </span>
                      <span className="text-neutral-400">: </span>
                      <span className="text-neutral-100">{entry.message}</span>
                    </ChatMessageRow>
                  )
                )}
              </>
            ) : chatTab === 'community' ? (
              <>
                {communityMessages.length === 0 && (
                  <p className="text-neutral-400">{communityText(language, 'chatEmpty')}</p>
                )}
                {communityMessages.map((entry, index) => (
                  <ChatMessageRow
                    key={entry.id}
                    className="break-words"
                    sentAt={entry.sentAt}
                    previousSentAt={communityMessages[index - 1]?.sentAt}
                    language={language}
                  >
                    <span
                      className="text-sky-300"
                      onContextMenu={(event) => showPlayerMenu(event, entry.sender)}
                    >
                      {entry.sender.username}
                    </span>
                    <span className="text-neutral-400">: </span>
                    <span className="text-neutral-100">{entry.message}</span>
                  </ChatMessageRow>
                ))}
              </>
            ) : chatTab === 'language' ? (
              <>
                {languageEntries.length === 0 && (
                  <p className="text-neutral-500">No messages in {globalLanguageLabel} chat yet.</p>
                )}
                {languageEntries.map((entry, index) => (
                  <ChatMessageRow
                    key={entry.id}
                    className="break-words"
                    sentAt={entry.sentAt}
                    previousSentAt={languageEntries[index - 1]?.sentAt}
                    language={language}
                  >
                    <span className="text-violet-300">[{globalChatLanguage.toUpperCase()}] </span>
                    {entry.sender.id.startsWith('discord:') ? (
                      <>
                        <span role="img" aria-label="Discord" title="Discord" className="inline-flex items-center align-middle text-indigo-300">
                          [<CommunitySocialIcon label="Discord" className="mx-px size-3" />]
                        </span>{' '}
                        <span className="text-white">{entry.sender.username.replace(/ \(Discord\)$/, '')}</span>
                      </>
                    ) : (
                      <span
                        className={twMerge(
                          entry.sender.id === playerId
                            ? 'text-amber-300'
                            : 'cursor-context-menu text-white transition hover:text-sky-300 hover:underline'
                        )}
                        title={entry.sender.id === playerId ? undefined : translate(language, 'profile.addFriend')}
                        onContextMenu={(event) => showPlayerMenu(event, entry.sender)}
                      >
                        {entry.sender.username}
                      </span>
                    )}
                    <span className="text-neutral-400">: </span>
                    <span className="text-neutral-100">{entry.message}</span>
                  </ChatMessageRow>
                ))}
              </>
            ) : (
              <>
                {globalFeed.length === 0 && (
                  <p className="text-neutral-500">Global messages appear here.</p>
                )}
                {globalFeed.map(({ kind, entry }, index) =>
                  kind === 'announcement' ? (
                    <ChatMessageRow
                      key={entry.id}
                      className="break-words text-amber-200"
                      sentAt={entry.sentAt}
                      previousSentAt={globalFeed[index - 1]?.sentAt}
                      language={language}
                    >
                      <span>[{translate(language, 'chat.communityAnnouncement')}] </span>
                      <a
                        href={entry.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-sky-300 underline underline-offset-2 transition hover:text-sky-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
                      >
                        {translate(language, 'chat.communityVisit', { platform: entry.label })} ↗
                      </a>
                    </ChatMessageRow>
                  ) : (
                    <ChatMessageRow
                      key={entry.id}
                      className="break-words"
                      sentAt={entry.sentAt}
                      previousSentAt={globalFeed[index - 1]?.sentAt}
                      language={language}
                    >
                      <span className="text-cyan-300">[Global] </span>
                      <span
                        className={twMerge(
                          entry.sender.id === playerId
                            ? 'text-amber-300'
                            : 'cursor-context-menu text-white transition hover:text-sky-300 hover:underline'
                        )}
                        title={
                          entry.sender.id === playerId ? undefined : 'Right-click to add friend'
                        }
                        onContextMenu={(event) => showPlayerMenu(event, entry.sender)}
                      >
                        {entry.sender.username}
                      </span>
                      <span className="text-neutral-400">: </span>
                      <span className="text-neutral-100">{entry.message}</span>
                    </ChatMessageRow>
                  )
                )}
              </>
            )}
          </div>

          {canSend ? (
            <form
              className="relative border-t border-white/15 bg-black/50 p-2"
              onSubmit={handleSubmit}
            >
              <ChatCommandPopover
                draft={draft}
                onChoose={(value) => {
                  setDraft(value)
                  inputRef.current?.focus()
                }}
              />
              <div className="flex">
                <input
                  ref={inputRef}
                  className="h-9 min-w-0 flex-1 rounded-none border border-transparent bg-transparent px-2 text-sm outline-none placeholder:text-neutral-500"
                  value={draft}
                  maxLength={300}
                  placeholder={placeholder}
                  aria-label={messageLabel}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <Button
                  className="h-9 rounded-none bg-transparent px-4 text-xs tracking-wide text-neutral-300 uppercase hover:bg-white/5 hover:text-white disabled:bg-transparent"
                  variant="ghost"
                  type="submit"
                  disabled={!draft.trim() || sending || commandPending}
                >
                  {communityText(language, 'send')}
                </Button>
              </div>
              <p
                className="h-4 truncate px-2 text-xs text-red-400"
                role={error ? 'alert' : undefined}
              >
                {error}
              </p>
            </form>
          ) : (
            <div className="border-t border-white/15 bg-black/50 p-2">
              <Button
                className="h-9 w-full rounded-none text-xs tracking-wide uppercase"
                variant="ghost"
                disabled={partyEntries.length === 0}
                onClick={clearPartyChat}
              >
                {partyEntries.length > 0
                  ? 'Party ended · Clear messages'
                  : 'Party chat unavailable'}
              </Button>
            </div>
          )}
        </aside>
      )}
      {playerMenu && (
        <div
          ref={playerMenuRef}
          className="fixed z-50 min-w-44 overflow-hidden border border-white/15 bg-neutral-800 py-1 text-white shadow-xl"
          style={{ left: playerMenu.x, top: playerMenu.y }}
          role="menu"
          aria-label={`Options for ${playerMenu.player.username}`}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            role="menuitem"
            disabled={actingPlayerId === playerMenu.player.id}
            onClick={sendFriendRequest}
          >
            <UserPlus className="size-4 text-sky-300" aria-hidden="true" /> Send friend request
          </button>
        </div>
      )}
    </>
  )
  return (
    <>
      {!pendingHostBrand && !brand?.communityBrandOnly && <ChatAnnouncements />}
      {chatDock ? createPortal(content, chatDock) : content}
    </>
  )
}
