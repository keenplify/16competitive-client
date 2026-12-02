import { useRef, useState, type JSX } from 'react'
import { Button } from '../../components/ui/Button'
import { useAuthStore } from '../auth/auth.store'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'
import { hasPartnerPageContext } from '../partner-branding/partner-identity'

const archive = 'https://github.com/keenplify/16competitive-client/releases/download/cs13-mod-files-v1/CS-1.3-Mod-Files.zip'

export function useCs13SetupKey(): string | null {
  const session = useAuthStore(s => s.session)
  const policy = usePartnerBrandingStore()
  if (!session || policy.accountId !== session.player.id || !policy.resolved || !policy.vipResolved) return null
  const community = policy.branding ?? policy.joinedBranding
  if (community ? community.offerCs13Installer !== true : session.partnerLogin || hasPartnerPageContext() || location.hostname.endsWith('.olaguergeyming.com')) return null
  if (!/Win|Linux|Mac/i.test(navigator.platform) || /Android/i.test(navigator.userAgent) || (/Mac/i.test(navigator.platform) && navigator.maxTouchPoints > 1)) return null
  return `16competitive.cs13-setup.v1.${session.player.id}.${community?.partnerId ?? 'public'}`
}

export function PartnerCs13InstallerSetting(): JSX.Element | null {
  const accountId = useAuthStore(s => s.session?.player.id)
  const { branding, refresh } = usePartnerBrandingStore()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const save = window.api.partnerBranding.setCs13InstallerOffer
  if (!accountId || !branding || branding.partnerId !== accountId || !save) return null
  return <div className="mt-4">
    <label className="flex items-center gap-3">
      <input type="checkbox" disabled={busy} checked={branding.offerCs13Installer === true}
        onChange={async event => {
          const enabled = event.currentTarget.checked
          setBusy(true)
          setError(false)
          try { await save(enabled); await refresh(accountId) }
          catch { setError(true) }
          finally { setBusy(false) }
        }} />
      Offer CS 1.3 mod files to my community during setup
    </label>
    {error && <p role="alert">Could not save your community setting. Try again.</p>}
  </div>
}

export function Cs13ModSetup({ finish }: { finish?: () => void }): JSX.Element {
  const folder = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const installer = /win/i.test(navigator.platform) ? 'Install-Windows.cmd' : /mac/i.test(navigator.platform) ? 'Install-macOS.command' : 'Install-Linux.sh'

  async function check(files: File[]) {
    const relative = (file: File) => file.webkitRelativePath.split('/').slice(1).join('/').toLowerCase()
    const manifest = files.find(file => relative(file) === 'liblist.gam')
    try {
      if (!manifest || manifest.size > 65536 ||
          !/^\s*version\s+"1\.3"\s*$/im.test(await manifest.text()) ||
          !files.some(file => relative(file) === 'cl_dlls/client.dll'))
        throw new Error()
      setMessage('CS 1.3 mod files found. You can continue with your existing installation.')
    } catch {
      setMessage('Choose the CS 1.3 mod folder containing liblist.gam and cl_dlls.')
    }
  }

  return <div className="space-y-4">
    <p className="text-sm text-neutral-300">Install the mod files beside your Half-Life valve folder, or check an existing CS 1.3 folder. Native Mac gameplay is still in development.</p>
    <div className="flex flex-wrap gap-3">
      <a className="inline-flex items-center bg-sky-400 px-4 py-2 font-semibold text-black" href={archive} onClick={() => setMessage(`Extract the ZIP and open ${installer}. Choose the game data folder containing valve.`)}>Install mod files</a>
      <Button variant="secondary" onClick={() => folder.current?.click()}>Use existing folder</Button>
      {finish && <Button variant="ghost" onClick={finish}>{message ? 'Continue' : 'Skip for now'}</Button>}
    </div>
    <input hidden type="file" multiple ref={node => { folder.current = node; node?.setAttribute('webkitdirectory', '') }} onChange={event => {
      const files = Array.from(event.currentTarget.files ?? [])
      event.currentTarget.value = ''
      if (files.length) void check(files)
    }} />
    {message && <p role="status" className="text-sm text-sky-200">{message}</p>}
  </div>
}
