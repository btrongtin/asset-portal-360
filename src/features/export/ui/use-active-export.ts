import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { CreateExportRequest } from '@/domain/export'
import { browserStorage } from '@/shared/lib/storage'
import { cancelExport, createExport } from '../api/exports-api'
import { exportJobQueryKey, useExportJob } from '../api/use-export-job'
import { type ActiveExport, clearActiveExport, loadActiveExport, saveActiveExport } from '../core/export-storage'
import { trayView } from '../core/tray-view'
import { useDownload } from './use-download'

/**
 * The one export the tray follows: restored from storage after a reload, polled
 * through useExportJob, and the actions the tray offers on it.
 */
export function useActiveExport() {
  const [restored] = useState(() => loadActiveExport(browserStorage()))
  const [entry, setEntry] = useState<ActiveExport | null>(restored)
  const tracking = useExportJob(entry?.exportId ?? null)
  // Only the export restored from storage can have been mid-download when the page closed.
  const restartAfterReload = restored?.downloading === true && entry?.exportId === restored.exportId
  const download = useDownload(tracking.job, { restartAfterReload })
  const queryClient = useQueryClient()

  const cancel = useMutation({
    mutationFn: (exportId: string) => cancelExport(exportId),
    // Send it even when the browser reports offline: a failure shows a message, a paused
    // mutation would only leave Cancel disabled with nothing said.
    networkMode: 'always',
    // Show "Export cancelled." now instead of at the next poll.
    onSuccess: (_, exportId) => queryClient.invalidateQueries({ queryKey: exportJobQueryKey(exportId) }),
  })

  const cancelRequest = cancel.isPending ? 'pending' : cancel.isError ? 'failed' : null
  const view = entry ? trayView(tracking, download.snapshot, cancelRequest) : null

  const retryPackaging = useMutation({
    // One key per failed job, so a double click on Retry still makes one new job.
    mutationFn: ({ failedId, request }: { failedId: string; request: CreateExportRequest }) =>
      createExport(request, `retry-of-${failedId}`),
    onSuccess: ({ exportId }, { request }) => {
      const next: ActiveExport = { exportId, request, downloading: false }
      saveActiveExport(browserStorage(), next)
      setEntry(next)
    },
  })

  const resetActions = () => {
    cancel.reset()
    retryPackaging.reset()
  }

  return {
    view,
    /** An unfinished export (packaging or downloading) holds the tray; Export images waits until it is done. */
    busy: view?.kind === 'packaging' || view?.kind === 'downloading' || view?.kind === 'paused',
    /** The dialog created (and saved) a new export. */
    start: (next: ActiveExport) => {
      resetActions()
      setEntry(next)
    },
    /** Cancels for real in both stages: aborts the download, then deletes the job on the server. */
    cancel: () => {
      if (!entry) return
      // A Cancel pressed as the last byte arrived finds the file saved: keep it, delete nothing.
      if ((view?.kind === 'downloading' || view?.kind === 'paused') && !download.cancel()) return
      cancel.mutate(entry.exportId)
    },
    startDownload: download.start,
    resumeDownload: download.resume,
    cancelling: cancel.isPending,
    cancelError: cancel.error,
    retryPackaging: () => entry && retryPackaging.mutate({ failedId: entry.exportId, request: entry.request }),
    retryingPackaging: retryPackaging.isPending,
    retryPackagingError: retryPackaging.error,
    retryPolling: tracking.retry,
    dismiss: () => {
      clearActiveExport(browserStorage())
      resetActions()
      setEntry(null)
    },
  }
}
