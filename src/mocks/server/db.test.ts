import { expect, test } from 'vitest'
import { createMemoryStorage } from '@/shared/lib/storage'
import { createMockDb, type StoredJob } from './db'

const input: Omit<StoredJob, 'id'> = {
  productId: 'wrenmoor-sofa',
  variantIds: ['stone', 'fjord'],
  preset: 'web-1600',
  total: 144,
  sizeBytes: 1000,
  createdAt: 0,
  msPerImage: 60,
  failAt: null,
  cancelledAt: null,
  fileName: 'wrenmoor-sofa_web-1600.zip',
}

test('the same idempotency key returns the same job', () => {
  const db = createMockDb(createMemoryStorage())
  const first = db.createJob(input, 'key-1')
  const second = db.createJob({ ...input, createdAt: 99 }, 'key-1')

  expect(second.id).toBe(first.id)
  expect(second.createdAt).toBe(0)
  expect(db.listJobs()).toHaveLength(1)
})

test('different keys create different jobs', () => {
  const db = createMockDb(createMemoryStorage())
  const a = db.createJob(input, 'key-a')
  const b = db.createJob(input, 'key-b')
  expect(a.id).not.toBe(b.id)
  expect(db.listJobs()).toHaveLength(2)
})

test('jobs and keys survive a new db on the same storage (a reload)', () => {
  const storage = createMemoryStorage()
  const job = createMockDb(storage).createJob(input, 'key-1')

  const reloaded = createMockDb(storage)
  expect(reloaded.getJob(job.id)).toEqual(job)
  expect(reloaded.createJob(input, 'key-1').id).toBe(job.id)
})

test('getJob returns null for an unknown id', () => {
  expect(createMockDb(createMemoryStorage()).getJob('nope')).toBeNull()
})

test('cancelJob records the first cancel time only', () => {
  const db = createMockDb(createMemoryStorage())
  const job = db.createJob(input, 'key-1')

  expect(db.cancelJob(job.id, 500)?.cancelledAt).toBe(500)
  expect(db.cancelJob(job.id, 900)?.cancelledAt).toBe(500)
  expect(db.getJob(job.id)?.cancelledAt).toBe(500)
  expect(db.cancelJob('nope', 1)).toBeNull()
})

test('findJobByKey returns the job created with that key, or null', () => {
  const db = createMockDb(createMemoryStorage())
  const job = db.createJob(input, 'key-1')
  expect(db.findJobByKey('key-1')).toEqual(job)
  expect(db.findJobByKey('key-2')).toBeNull()
})
