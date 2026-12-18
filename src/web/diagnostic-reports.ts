import { validateReportImages, type DiagnosticLogsApi } from '../shared/diagnostic-logs'

type ReportResult = { id: string; createdAt: string }
type Dependencies = {
  session: () => string | null
  /** Sends the session when signedIn; a signed-out report goes without one. */
  post: (body: Record<string, unknown>, signedIn: boolean) => Promise<ReportResult>
  logs: (matchId?: string) => Promise<string>
  prepare: NonNullable<DiagnosticLogsApi['compatibility']>
  upload: (reportId: string, previewId: string) => Promise<void>
}
export function createWebDiagnosticReports(deps: Dependencies): DiagnosticLogsApi {
  return {
    compatibility: deps.prepare,
    get: async () => [],
    async report(description, rendererLogs, matchId, images, compatibilityId, contact) {
      const owner = deps.session()
      if (!owner) {
        // Players who cannot sign in can still report it, without an account,
        // match or game files.
        if (compatibilityId) throw new Error('COMPATIBILITY_ACCOUNT_CHANGED')
        matchId = undefined
      }
      const helperLogs = await deps
        .logs(matchId)
        .catch(
          () =>
            '[Native helper diagnostics] Unavailable; reconnect the helper to include game logs.'
        )
      if (deps.session() !== owner) throw new Error('COMPATIBILITY_ACCOUNT_CHANGED')
      const signedOutContact = owner ? '' : (contact?.trim().slice(0, 200) ?? '')
      const report = await deps.post(
        {
          images: validateReportImages(images),
          ...(compatibilityId ? { deduplicationKey: `compatibility:${compatibilityId}` } : {}),
          description,
          ...(matchId ? { matchId } : {}),
          ...(signedOutContact ? { contact: signedOutContact } : {}),
          logs: `${rendererLogs.join('\n').slice(-300_000) || '[no renderer logs]'}\n\n${helperLogs}`,
          clientVersion: 'web'
        },
        Boolean(owner)
      )
      if (compatibilityId) {
        if (deps.session() !== owner) throw new Error('COMPATIBILITY_ACCOUNT_CHANGED')
        await deps.upload(report.id, compatibilityId)
      }
      return report
    }
  }
}
