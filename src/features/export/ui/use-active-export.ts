import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { CreateExportRequest } from '@/domain/export'
import { browserStorage } from '@/shared/lib/storage'
import { cancelExport, createExport } from '../api/exports-api'
import { exportJobQueryKey, useExportJob } from '../api/use-export-job'
import { type ActiveExport, clearActiveExport, loadActiveExport, saveActiveExport } from '../core/export-storage'
import { trayView } from '../core/tray-view'

/**
 * The one export the tray follows: restored from storage after a reload, polled
 * through useExportJob, and the actions the tray offers on it.
 */
export function useActiveExport() {
  const [entry, setEntry] = useState<ActiveExport | null>(() => loadActiveExport(browserStorage()))
  const tracking = useExportJob(entry?.exportId ?? null)
  const view = entry ? trayView(tracking) : null
  const queryClient = useQueryClient()

  const cancel = useMutation({
    mutationFn: (exportId: string) => cancelExport(exportId),
    // Show "Export cancelled." now instead of at the next poll.
    onSuccess: (_, exportId) => queryClient.invalidateQueries({ queryKey: exportJobQueryKey(exportId) }),
  })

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
    /** An unfinished export holds the tray; Export images waits until it is done. */
    busy: view?.kind === 'packaging',
    /** The dialog created (and saved) a new export. */
    start: (next: ActiveExport) => {
      resetActions()
      setEntry(next)
    },
    cancel: () => entry && cancel.mutate(entry.exportId),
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
