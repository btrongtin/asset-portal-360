import type { ExportJob } from '@/domain/export'
import type { ApiError } from '@/shared/api/http'
import { formatBytes } from '@/shared/lib/format'

/** What polling knows about the active export (see useExportJob). */
export interface TrackedJob {
  /** Last job state the server reported (kept while a poll fails). */
  job: ExportJob | undefined
  /** The last poll could not reach the server; polling goes on and the job is not failed. */
  isWaitingForNetwork: boolean
  /** The job did not finish within the timeout; polling stopped. */
  isTimedOut: boolean
  /** The server rejected the poll (e.g. 404 after the demo was reset); polling stopped. */
  error: ApiError | null
}

/** What the progress tray shows. Every value comes from the job state the API returned. */
export type TrayView =
  | {
      kind: 'packaging'
      text: string
      /** 0–100 from processed/total; null while the count says nothing yet (indeterminate bar). */
      progress: number | null
      note: string | null
    }
  | { kind: 'ready'; text: string; downloadLabel: string }
  | { kind: 'failed' | 'cancelled' | 'timed-out' | 'gone'; text: string }

export function trayView({ job, isWaitingForNetwork, isTimedOut, error }: TrackedJob): TrayView {
  if (error) return { kind: 'gone', text: 'This export is no longer available.' }

  switch (job?.status) {
    case 'ready':
      return {
        kind: 'ready',
        text: 'Your images are ready.',
        downloadLabel: `Download (${formatBytes(job.sizeBytes ?? 0)})`,
      }
    case 'failed':
      return { kind: 'failed', text: "Couldn't package the images (server error)." }
    case 'cancelled':
      return { kind: 'cancelled', text: 'Export cancelled.' }
  }

  if (isTimedOut) return { kind: 'timed-out', text: 'Export is taking longer than expected.' }

  const note = isWaitingForNetwork ? 'Waiting for connection…' : null
  if (!job) return { kind: 'packaging', text: 'Preparing images…', progress: null, note }
  return {
    kind: 'packaging',
    text: `Preparing ${job.processed}/${job.total} images`,
    progress: job.status === 'queued' || job.total === 0 ? null : (job.processed / job.total) * 100,
    note,
  }
}
