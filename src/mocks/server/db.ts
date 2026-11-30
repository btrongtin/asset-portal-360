import type { ExportPresetId } from '@/domain/product'
import { randomId } from '@/shared/lib/id'
import { type KeyValueStorage, readJson, writeJson } from '@/shared/lib/storage'

/**
 * An export job as the mock server keeps it. Progress is not stored: it is
 * computed from `createdAt` and `msPerImage` (job-progress.ts), so a reload
 * reports the same progress as the page before it.
 */
export interface StoredJob {
  id: string
  productId: string
  variantIds: string[]
  preset: ExportPresetId
  total: number
  sizeBytes: number
  createdAt: number
  msPerImage: number
  /** Packaging fails once this many images are done; null = never. */
  failAt: number | null
  cancelledAt: number | null
  fileName: string
}

export interface MockDb {
  /** Creates a job, or returns the one already created with this idempotency key. */
  createJob(input: Omit<StoredJob, 'id'>, idempotencyKey: string): StoredJob
  getJob(id: string): StoredJob | null
  findJobByKey(idempotencyKey: string): StoredJob | null
  /** Marks the job cancelled at `now`; a second cancel keeps the first time. */
  cancelJob(id: string, now: number): StoredJob | null
  listJobs(): StoredJob[]
}

const JOBS_KEY = 'mock:jobs'
const IDEMPOTENCY_KEY = 'mock:idempotency'

/** Mock database persisted in `storage` (localStorage in the browser), so jobs survive a reload. */
export function createMockDb(storage: KeyValueStorage): MockDb {
  const readJobs = () => readJson<Record<string, StoredJob>>(storage, JOBS_KEY, {})
  const writeJobs = (jobs: Record<string, StoredJob>) => writeJson(storage, JOBS_KEY, jobs)
  const readKeys = () => readJson<Record<string, string>>(storage, IDEMPOTENCY_KEY, {})
  const findJobByKey = (idempotencyKey: string) => readJobs()[readKeys()[idempotencyKey]] ?? null

  return {
    createJob(input, idempotencyKey) {
      const existing = findJobByKey(idempotencyKey)
      if (existing) return existing
      const jobs = readJobs()
      const keys = readKeys()

      const job: StoredJob = { ...input, id: randomId() }
      writeJobs({ ...jobs, [job.id]: job })
      writeJson(storage, IDEMPOTENCY_KEY, { ...keys, [idempotencyKey]: job.id })
      return job
    },
    getJob: (id) => readJobs()[id] ?? null,
    findJobByKey,
    cancelJob(id, now) {
      const jobs = readJobs()
      const job = jobs[id]
      if (!job) return null
      if (job.cancelledAt !== null) return job
      const cancelled = { ...job, cancelledAt: now }
      writeJobs({ ...jobs, [id]: cancelled })
      return cancelled
    },
    listJobs: () => Object.values(readJobs()).sort((a, b) => a.createdAt - b.createdAt),
  }
}
