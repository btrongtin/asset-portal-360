import type { ExportJob } from '@/domain/export'
import type { ApiError } from '@/shared/api/http'
import { formatBytes, formatDuration, formatPercent } from '@/shared/lib/format'
import { DOWNLOAD_MAX_RETRIES } from './download-manager'
import { type DownloadState, selectProgress } from './download-reducer'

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

/** The client's download of a ready export: its state plus what was measured from the bytes. */
export interface DownloadSnapshot {
  state: DownloadState
  /** Bytes per second over the last seconds; null until measured. */
  speed: number | null
  etaSeconds: number | null
}

/**
 * What the progress tray shows. Every value comes from the job state the API
 * returned or from the bytes the download really received.
 */
export type TrayView =
  | {
      kind: 'packaging'
      text: string
      /** 0–100 from processed/total; null while the count says nothing yet (indeterminate bar). */
      progress: number | null
      note: string | null
    }
  | { kind: 'ready'; text: string; downloadLabel: string }
  | {
      kind: 'downloading'
      /** transferring: bytes flowing; waiting: offline until the network is back; retrying: backoff. */
      status: 'transferring' | 'waiting' | 'retrying'
      text: string
      detail: string | null
      /** 0–100 from the bytes received; null when the file size is unknown (indeterminate bar). */
      progress: number | null
      /** Why the download started over, while it does. */
      note: string | null
    }
  | { kind: 'paused'; text: string; progress: number | null }
  /** `fileName` is kept apart so the tray can keep it on one line. */
  | { kind: 'downloaded'; text: string; fileName: string }
  | {
      kind: 'download-failed' | 'failed' | 'cancelled' | 'cancelling' | 'cancel-failed' | 'timed-out' | 'gone'
      text: string
    }

/** The DELETE sent by Cancel: still on its way, or it did not reach the server. */
export type CancelRequest = 'pending' | 'failed' | null

const RESTART_NOTES: Record<NonNullable<DownloadState['restartReason']>, string> = {
  'range-not-supported': "Can't resume, restarting from the beginning: the server doesn't support resuming",
  'file-changed': "Can't resume, restarting from the beginning: the file changed on the server",
  reloaded: "Download restarted from the beginning — partial data isn't kept after a reload.",
}

const speedText = (speed: number) => `${formatBytes(speed)}/s`

function downloadView({ state, speed, etaSeconds }: DownloadSnapshot, fileName: string | undefined): TrayView {
  const ratio = selectProgress(state)
  const progress = ratio === null ? null : Math.floor(ratio * 100)
  /** Where the download stands: "63%", or the bytes when the size is unknown. */
  const at = ratio === null ? `after ${formatBytes(state.received)}` : `at ${formatPercent(ratio)}`
  const received = `${formatBytes(state.received)} downloaded`

  switch (state.phase) {
    case 'completed': {
      const name = fileName ?? 'the file'
      return { kind: 'downloaded', text: `Downloaded ${name}.`, fileName: name }
    }
    case 'cancelled':
      return { kind: 'cancelled', text: 'Export cancelled.' }
    case 'failed':
      return { kind: 'download-failed', text: state.error ?? "Couldn't download the file." }
    case 'paused':
      return { kind: 'paused', text: `Download paused ${at}.`, progress }
  }

  const base = { kind: 'downloading' as const, progress, note: state.restartReason && RESTART_NOTES[state.restartReason] }
  if (state.phase === 'waiting-for-network') {
    return {
      ...base,
      status: 'waiting',
      text: `Connection lost ${at}. Will resume automatically when you're back online.`,
      detail: received,
    }
  }
  if (state.phase === 'retrying') {
    return {
      ...base,
      status: 'retrying',
      text: `Retrying… (attempt ${state.attempt} of ${DOWNLOAD_MAX_RETRIES})`,
      detail: received,
    }
  }
  if (ratio === null || state.total === null) {
    const text = state.received === 0 ? 'Starting download…' : received
    return { ...base, status: 'transferring', text: speed === null ? text : `${text} at ${speedText(speed)}`, detail: null }
  }
  const left = etaSeconds === null ? '' : `, about ${formatDuration(etaSeconds)} left`
  return {
    ...base,
    status: 'transferring',
    text: `${formatPercent(ratio)} of ${formatBytes(state.total)}${left}`,
    detail: speed === null ? received : `${received} at ${speedText(speed)}`,
  }
}

/** The tray for the active export: the server's job state, then, once ready, the client's download. */
export function trayView(
  { job, isWaitingForNetwork, isTimedOut, error }: TrackedJob,
  download: DownloadSnapshot | null = null,
  cancelRequest: CancelRequest = null,
): TrayView {
  if (error) return { kind: 'gone', text: 'This export is no longer available.' }

  switch (job?.status) {
    case 'ready':
      // The transfer stopped here, but only the server's answer makes the export cancelled.
      if (download?.state.phase === 'cancelled' && cancelRequest === 'pending') {
        return { kind: 'cancelling', text: 'Cancelling the export…' }
      }
      if (download?.state.phase === 'cancelled' && cancelRequest === 'failed') {
        return { kind: 'cancel-failed', text: 'Download stopped. The export is still on the server.' }
      }
      if (download && download.state.phase !== 'idle') return downloadView(download, job.fileName)
      return {
        kind: 'ready',
        text: 'Your images are ready.',
        // No size reported: say nothing rather than "0 B".
        downloadLabel: job.sizeBytes === undefined ? 'Download' : `Download (${formatBytes(job.sizeBytes)})`,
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
