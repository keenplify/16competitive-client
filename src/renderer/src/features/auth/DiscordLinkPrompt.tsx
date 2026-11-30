import { useNavigationStore } from '../navigation/navigation.store'
import { useEffect, useState } from 'react'
import { toast } from 'react-toastify'
import { Button } from '../../components/ui/Button'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { useTranslation } from '../i18n/i18n'
import { useAuthStore } from './auth.store'

const intentKey = 'discord-link-requested'

function pendingIntent(): boolean {
  if (!/^https?:$/.test(location.protocol)) return false
  const url = new URL(location.href)
  if (url.searchParams.get('notifications') === 'discord') {
    sessionStorage.setItem('discord-settings-requested', '1')
    url.searchParams.delete('notifications')
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  }
  if (url.searchParams.get('link') === 'discord') {
    sessionStorage.setItem(intentKey, '1')
    url.searchParams.delete('link')
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  }
  return sessionStorage.getItem(intentKey) === '1'
}

export function DiscordLinkPrompt(): React.JSX.Element | null {
  const [requested, setRequested] = useState(pendingIntent)
  const [busy, setBusy] = useState(false)
  const session = useAuthStore(s => s.session)
  const { t } = useTranslation()
  useEffect(() => {
    if (session && sessionStorage.getItem('discord-settings-requested')) {
      sessionStorage.removeItem('discord-settings-requested')
      useNavigationStore.getState().openDiscordSettings()
    }
  }, [session])
  if (!requested || !session) return null
  const title = t('discord.link.question').replace('{name}', session.player.username)
  const dismiss = (): void => {
    sessionStorage.removeItem(intentKey)
    setRequested(false)
  }
  const link = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    const id = toast.loading(t('discord.link.pending'))
    try {
      const result = await window.api.auth.connectSocial('discord')
      if (!result.discord.connected) throw new Error('DISCORD_NOT_LINKED')
      toast.update(id, { render: t('discord.link.done'), type: 'success', isLoading: false, autoClose: 6000 })
      dismiss()
    } catch {
      toast.update(id, { render: t('discord.link.error'), type: 'error', isLoading: false, autoClose: 6000 })
    } finally { setBusy(false) }
  }
  return <ModalDialog open onClose={() => { if (!busy) dismiss() }} vguiTitlebar={false}
    labelledBy="discord-link-title" className="max-w-md" contentClassName="space-y-6 p-6">
    <h2 id="discord-link-title" className="text-xl font-semibold">{title}</h2>
    <div className="flex justify-end gap-2">
      <Button disabled={busy} onClick={dismiss}>{t('discord.link.cancel')}</Button>
      <Button disabled={busy} onClick={() => void link()}>{t('discord.link.confirm')}</Button>
    </div>
  </ModalDialog>
}
