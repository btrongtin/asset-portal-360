import { skipToken, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import type { ExportJob, ExportStatus } from '@/domain/export'
import { ApiError, type ApiClientError, NetworkError } from '@/shared/api/http'
import { getExport } from './exports-api'

export const POLL_INTERVAL_MS = 1000
export const POLL_TIMEOUT_MS = 300_000

const FINAL_STATUSES: readonly ExportStatus[] = ['ready', 'failed', 'cancelled']

export interface ExportJobState {
  /** Last job state the server reported (kept while a poll fails). */
  job: ExportJob | undefined
  /** The last poll could not reach the server; polling goes on and the job is not failed. */
  isWaitingForNetwork: boolean
  /** The job did not finish within the timeout; polling stopped. */
  isTimedOut: boolean
  /** The server rejected the poll (e.g. 404 after the demo was reset); polling stopped. */
  error: ApiError | null
}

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
  // Which export timed out, so a new export id starts with a fresh timer.
  const [timedOutId, setTimedOutId] = useState<string | null>(null)
  const isTimedOut = exportId !== null && timedOutId === exportId

  const query = useQuery<ExportJob, ApiClientError>({
    queryKey: ['export-job', exportId],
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
    const timer = setTimeout(() => setTimedOutId(exportId), timeoutMs)
    return () => clearTimeout(timer)
  }, [exportId, stopped, timeoutMs])

  return {
    job: query.data,
    isWaitingForNetwork: !finished && query.error instanceof NetworkError,
    isTimedOut: isTimedOut && !stopped,
    error,
  }
}
