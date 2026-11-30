import { expect, test } from 'vitest'
import type { StoredJob } from './db'
import { computeJobState, QUEUED_MS } from './job-progress'

function job(overrides: Partial<StoredJob> = {}): StoredJob {
  return {
    id: 'job-1',
    productId: 'wrenmoor-sofa',
    variantIds: ['stone', 'fjord'],
    preset: 'web-1600',
    total: 144,
    sizeBytes: 12_345_678,
    createdAt: 0,
    msPerImage: 60,
    failAt: null,
    cancelledAt: null,
    fileName: 'wrenmoor-sofa_web-1600.zip',
    ...overrides,
  }
}

test('waits in the queue for the first 500 ms', () => {
  expect(QUEUED_MS).toBe(500)
  expect(computeJobState(job(), 100)).toMatchObject({ status: 'queued', processed: 0, total: 144 })
})

test('processes one image per msPerImage after the queue', () => {
  expect(computeJobState(job(), 500 + 60 * 48)).toMatchObject({ status: 'processing', processed: 48 })
})

test('counts from createdAt, not from zero', () => {
  expect(computeJobState(job({ createdAt: 10_000 }), 10_000 + 500 + 60 * 10).processed).toBe(10)
})

test('becomes ready with size and file name once every image is processed', () => {
  expect(computeJobState(job(), 500 + 60 * 144)).toEqual({
    id: 'job-1',
    status: 'ready',
    processed: 144,
    total: 144,
    sizeBytes: 12_345_678,
    fileName: 'wrenmoor-sofa_web-1600.zip',
  })
})

test('size and file name are only reported when ready', () => {
  const state = computeJobState(job(), 500 + 60 * 10)
  expect(state.sizeBytes).toBeUndefined()
  expect(state.fileName).toBeUndefined()
})

test('fails at failAt with a packaging error', () => {
  expect(computeJobState(job({ failAt: 72 }), 10_000_000)).toMatchObject({
    status: 'failed',
    processed: 72,
    error: { code: 'packaging_failed', stage: 'packaging' },
  })
})

test('is still processing just before failAt', () => {
  expect(computeJobState(job({ failAt: 72 }), 500 + 60 * 71)).toMatchObject({ status: 'processing', processed: 71 })
})

test('a cancelled job stays cancelled and stops counting', () => {
  const cancelled = job({ cancelledAt: 1000 })
  expect(computeJobState(cancelled, 9_999_999)).toMatchObject({ status: 'cancelled', processed: 8 })
})

test('processed never goes down as time passes', () => {
  for (const variant of [job(), job({ failAt: 72 }), job({ cancelledAt: 4000 })]) {
    let last = 0
    for (let now = 0; now <= 20_000; now += 37) {
      const { processed, total } = computeJobState(variant, now)
      expect(processed).toBeGreaterThanOrEqual(last)
      expect(processed).toBeLessThanOrEqual(total)
      last = processed
    }
  }
})
