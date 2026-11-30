import type { ExportJob } from '@/domain/export'
import type { StoredJob } from './db'

/** A new job waits this long before the first image is processed. */
export const QUEUED_MS = 500

const PACKAGING_ERROR = {
  code: 'packaging_failed',
  message: "Couldn't package the images (server error).",
  stage: 'packaging',
} as const

/**
 * The job as the API reports it at `now`. Derived from time since `createdAt`,
 * so it never goes backwards and is the same after a reload. Cancelling
 * freezes the count at the cancel time.
 */
export function computeJobState(job: StoredJob, now: number): ExportJob {
  const { id, total } = job
  const at = job.cancelledAt === null ? now : Math.min(now, job.cancelledAt)
  const elapsed = at - job.createdAt - QUEUED_MS
  const done = elapsed < 0 ? 0 : Math.min(total, Math.floor(elapsed / job.msPerImage))
  const processed = job.failAt === null ? done : Math.min(done, job.failAt)

  if (job.cancelledAt !== null) return { id, status: 'cancelled', processed, total }
  if (job.failAt !== null && done >= job.failAt) {
    return { id, status: 'failed', processed, total, error: { ...PACKAGING_ERROR } }
  }
  if (elapsed < 0) return { id, status: 'queued', processed, total }
  if (processed < total) return { id, status: 'processing', processed, total }
  return { id, status: 'ready', processed, total, sizeBytes: job.sizeBytes, fileName: job.fileName }
}
