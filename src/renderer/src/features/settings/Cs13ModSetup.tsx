import { useEffect, useRef, useState, type JSX } from 'react'
import { toast } from 'react-toastify'
import { downloadManualCs13 } from './cs13-manual-download'
import { Button } from '../../components/ui/Button'
import { useAuthStore } from '../auth/auth.store'
import { manualCs13Copy } from '../i18n/cs13-manual-setup'
import { useTranslation } from '../i18n/i18n'
import { usePartnerBrandingStore } from '../partner-branding/partner-branding.store'

export function PartnerCs13InstallerSetting(): JSX.Element | null {
  const accountId = useAuthStore((s) => s.session?.player.id)
  const { branding, refresh } = usePartnerBrandingStore()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const save = window.api.partnerBranding.setCs13InstallerOffer
  if (!accountId || !branding || branding.partnerId !== accountId || !save) return null
  return (
    <div className="mt-4">
      <label className="flex items-center gap-3">
        <input
          type="checkbox"
          disabled={busy}
          checked={branding.offerCs13Installer === true}
          onChange={async (event) => {
            const enabled = event.currentTarget.checked
            setBusy(true)
            setError(false)
            try {
              await save(enabled)
              await refresh(accountId)
            } catch {
              setError(true)
            } finally {
              setBusy(false)
            }
          }}
        />
        Offer CS 1.3 mod files to my community during setup
      </label>
      {error && <p role="alert">Could not save your community setting. Try again.</p>}
    </div>
  )
}

export function Cs13ModSetup({ finish }: { finish?: () => void }): JSX.Element {
  const folder = useRef<HTMLInputElement>(null)
  const transfer = useRef<AbortController | null>(null)
  useEffect(() => () => transfer.current?.abort(), [])
  const { language, t } = useTranslation()
  const copy = manualCs13Copy[language]
  const [status, setStatus] = useState<
    'idle' | 'downloading' | 'downloaded' | 'checking' | 'found' | 'invalid'
  >('idle')

  async function download(): Promise<void> {
    if (transfer.current) return
    const controller = new AbortController()
    transfer.current = controller
    setStatus('downloading')
    const feedback = toast.loading(copy.downloading)
    try {
      await downloadManualCs13(controller.signal)
      setStatus('downloaded')
      toast.update(feedback, {
        render: copy.downloaded,
        type: 'success',
        isLoading: false,
        autoClose: 4000
      })
    } catch {
      setStatus('idle')
      toast.update(feedback, {
        render: t(
          controller.signal.aborted ? 'nextInstall.cancelled' : 'legacy.error.installFailed'
        ),
        type: controller.signal.aborted ? 'info' : 'error',
        isLoading: false,
        autoClose: 5000
      })
    } finally {
      transfer.current = null
    }
  }

  async function check(files: File[]) {
    setStatus('checking')
    const feedback = toast.loading(copy.checking)
    const relative = (file: File) =>
      file.webkitRelativePath.split('/').slice(1).join('/').toLowerCase()
    const manifest = files.find((file) => relative(file) === 'liblist.gam')
    try {
      if (
        !manifest ||
        manifest.size > 65536 ||
        !/^\s*version\s+"1\.3"\s*$/im.test(await manifest.text()) ||
        !files.some((file) => relative(file) === 'cl_dlls/client.dll')
      )
        throw new Error()
      setStatus('found')
      toast.update(feedback, {
        render: copy.found,
        type: 'success',
        isLoading: false,
        autoClose: 4000
      })
    } catch {
      setStatus('invalid')
      toast.update(feedback, {
        render: copy.invalid,
        type: 'error',
        isLoading: false,
        autoClose: 5000
      })
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-neutral-300">
        {copy.extract}
        {/mac/i.test(navigator.platform) && ' ' + copy.mac}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button
          disabled={status === 'checking' || status === 'downloading'}
          onClick={() => void download()}
        >
          {copy.download}
        </Button>
        <Button
          variant="secondary"
          disabled={status === 'checking' || status === 'downloading'}
          onClick={() => folder.current?.click()}
        >
          {copy.check}
        </Button>
        {finish && (
          <Button variant="ghost" disabled={status === 'checking'} onClick={finish}>
            {t(status === 'found' || status === 'downloaded' ? 'legacy.continue' : 'legacy.skip')}
          </Button>
        )}
      </div>
      <input
        hidden
        type="file"
        multiple
        ref={(node) => {
          folder.current = node
          node?.setAttribute('webkitdirectory', '')
        }}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          if (files.length) void check(files)
        }}
      />
      <p role="status" className="min-h-10 text-sm text-sky-200">
        {status === 'idle' ? '' : copy[status]}
      </p>
    </div>
  )
}
