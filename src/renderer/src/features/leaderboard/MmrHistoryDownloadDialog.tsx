import type { FormEvent, JSX } from 'react'
import { Button } from '../../components/ui/Button'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { ModalHeader } from '../../components/ui/ModalHeader'
import { TextField } from '../../components/ui/TextField'
import { mmrHistoryRangeProblem } from '../../../../shared/mmr-history'
import { useTranslation, type TranslationKey } from '../i18n/i18n'
import { useLeaderboardStore } from './leaderboard.store'

const problemText: Record<'invalid' | 'order' | 'length', TranslationKey> = {
  invalid: 'leaderboard.history.rangeInvalid',
  order: 'leaderboard.history.rangeOrder',
  length: 'leaderboard.history.rangeLength'
}

/** Asks for a period, then downloads the MMR history of that period as an Excel file. */
export function MmrHistoryDownloadDialog(): JSX.Element | null {
  const { t } = useTranslation()
  const open = useLeaderboardStore((state) => state.downloadOpen)
  const range = useLeaderboardStore((state) => state.downloadRange)
  const downloading = useLeaderboardStore((state) => state.downloading)
  const close = useLeaderboardStore((state) => state.closeDownload)
  const setRange = useLeaderboardStore((state) => state.setDownloadRange)
  const download = useLeaderboardStore((state) => state.download)
  if (!open) return null

  const problem = mmrHistoryRangeProblem(range)
  const submit = (event: FormEvent): void => {
    event.preventDefault()
    void download()
  }

  return (
    <ModalDialog
      open
      vguiTitlebar={false}
      onClose={close}
      className="w-[calc(100%-2rem)] max-w-md border border-white/20 bg-[#09090b] shadow-2xl outline-none"
      labelledBy="mmr-history-download-title"
      describedBy="mmr-history-download-description"
    >
      <ModalHeader
        title={t('leaderboard.history.dialogTitle')}
        titleId="mmr-history-download-title"
        description={t('leaderboard.history.dialogDescription')}
        descriptionId="mmr-history-download-description"
        closeLabel={t('leaderboard.history.close')}
        busy={downloading}
        onClose={close}
      />
      <form className="grid gap-4 p-6" onSubmit={submit}>
        <div className="grid grid-cols-2 gap-4">
          <TextField
            id="mmr-history-from"
            type="date"
            label={t('leaderboard.history.from')}
            value={range.from}
            max={range.to || undefined}
            disabled={downloading}
            onChange={(event) => setRange({ from: event.target.value })}
          />
          <TextField
            id="mmr-history-to"
            type="date"
            label={t('leaderboard.history.to')}
            value={range.to}
            min={range.from || undefined}
            disabled={downloading}
            onChange={(event) => setRange({ to: event.target.value })}
          />
        </div>
        {/* The line is always there so a warning never moves the button. */}
        <p className="min-h-5 text-sm text-amber-200" role="status">
          {problem ? t(problemText[problem]) : ''}
        </p>
        <Button type="submit" className="w-full" disabled={downloading || problem !== null}>
          {t('leaderboard.history.downloadExcel')}
        </Button>
      </form>
    </ModalDialog>
  )
}
