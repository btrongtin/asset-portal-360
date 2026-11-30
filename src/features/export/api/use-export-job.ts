import { skipToken, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { ExportJob, ExportStatus } from '@/domain/export'
import { ApiError, type ApiClientError, NetworkError } from '@/shared/api/http'
import type { TrackedJob } from '../core/tray-view'
import { getExport } from './exports-api'

export const POLL_INTERVAL_MS = 1000
export const POLL_TIMEOUT_MS = 300_000

const FINAL_STATUSES: readonly ExportStatus[] = ['ready', 'failed', 'cancelled']

export interface ExportJobState extends TrackedJob {
  /** After a timeout: polls the same job again, with a fresh timeout. */
  retry: () => void
}

export const exportJobQueryKey = (exportId: string | null) => ['export-job', exportId] as const

const isFinal = (job: ExportJob | undefined) => job !== undefined && FINAL_STATUSES.includes(job.status)

/** A 4xx will not change on the next poll; network errors and 5xx may. */
const isPermanent = (error: ApiClientError | null): error is ApiError => error instanceof ApiError && error.status < 500

/**
 * Polls an export job until it is ready, failed or cancelled, the component
 * unmounts, or `timeoutMs` passes. Progress comes only from the server.
 */
export function useExportJob(
  exportId: string | null,
  { intervalMs = POLL_INTERVAL_MS, timeoutMs = POLL_TIMEOUT_MS }: { intervalMs?: number; timeoutMs?: number } = {},
): ExportJobState {
  // Each retry starts a new polling round with its own timer; a new export id does too.
  const [round, setRound] = useState(0)
  const [timedOut, setTimedOut] = useState<{ exportId: string; round: number } | null>(null)
  const isTimedOut = exportId !== null && timedOut?.exportId === exportId && timedOut.round === round

  const query = useQuery<ExportJob, ApiClientError>({
    queryKey: exportJobQueryKey(exportId),
    queryFn: exportId === null ? skipToken : ({ signal }) => getExport(exportId, signal),
    // Polling is the retry: a failed poll is tried again on the next tick.
    retry: false,
    refetchInterval: ({ state }) =>
      isTimedOut || isFinal(state.data) || isPermanent(state.error) ? false : intervalMs,
  })

  const finished = isFinal(query.data)
  const error = isPermanent(query.error) ? query.error : null
  const stopped = finished || error !== null

  useEffect(() => {
    if (exportId === null || stopped) return
    const timer = setTimeout(() => setTimedOut({ exportId, round }), timeoutMs)
    return () => clearTimeout(timer)
  }, [exportId, stopped, timeoutMs, round])

  return {
    job: query.data,
    // A failed poll, or a poll TanStack paused because the browser reports offline.
    isWaitingForNetwork: !finished && (query.error instanceof NetworkError || query.fetchStatus === 'paused'),
    isTimedOut: isTimedOut && !stopped,
    error,
    retry: () => {
      setRound((n) => n + 1)
      void query.refetch()
    },
  }
}
