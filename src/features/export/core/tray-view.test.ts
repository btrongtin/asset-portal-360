import { expect, test } from 'vitest'
import type { ExportJob } from '@/domain/export'
import { ApiError } from '@/shared/api/http'
import { type TrackedJob, trayView } from './tray-view'

function job(overrides: Partial<ExportJob>): ExportJob {
  return { id: 'job-1', status: 'processing', processed: 48, total: 144, ...overrides }
}

function tracked(overrides: Partial<TrackedJob>): TrackedJob {
  return { job: undefined, isWaitingForNetwork: false, isTimedOut: false, error: null, ...overrides }
}

test('before the first answer the export is preparing, with no progress value', () => {
  expect(trayView(tracked({}))).toEqual({
    kind: 'packaging',
    text: 'Preparing images…',
    progress: null,
    note: null,
  })
})

test('a queued job shows its count and an indeterminate bar', () => {
  expect(trayView(tracked({ job: job({ status: 'queued', processed: 0 }) }))).toMatchObject({
    kind: 'packaging',
    text: 'Preparing 0/144 images',
    progress: null,
  })
})

test('a processing job shows the server count as a percentage', () => {
  expect(trayView(tracked({ job: job({ processed: 36 }) }))).toEqual({
    kind: 'packaging',
    text: 'Preparing 36/144 images',
    progress: 25,
    note: null,
  })
})

test('a lost connection keeps the last progress and says it is waiting', () => {
  expect(trayView(tracked({ job: job({ processed: 72 }), isWaitingForNetwork: true }))).toMatchObject({
    kind: 'packaging',
    text: 'Preparing 72/144 images',
    progress: 50,
    note: 'Waiting for connection…',
  })
})

test('a ready job offers the download with its size', () => {
  expect(
    trayView(tracked({ job: job({ status: 'ready', processed: 144, sizeBytes: 11_600_000, fileName: 'a.zip' }) })),
  ).toEqual({ kind: 'ready', text: 'Your images are ready.', downloadLabel: 'Download (11.6 MB)' })
})

test('a failed job explains the packaging error', () => {
  expect(trayView(tracked({ job: job({ status: 'failed', processed: 72 }) }))).toEqual({
    kind: 'failed',
    text: "Couldn't package the images (server error).",
  })
})

test('a cancelled job says so', () => {
  expect(trayView(tracked({ job: job({ status: 'cancelled' }) }))).toEqual({
    kind: 'cancelled',
    text: 'Export cancelled.',
  })
})

test('a timed-out poll says the export is slow', () => {
  expect(trayView(tracked({ job: job({}), isTimedOut: true }))).toEqual({
    kind: 'timed-out',
    text: 'Export is taking longer than expected.',
  })
})

test('a job the server no longer knows is gone', () => {
  const error = new ApiError(404, { code: 'not_found', message: 'Export "job-1" not found.' })
  expect(trayView(tracked({ job: job({}), error }))).toEqual({
    kind: 'gone',
    text: 'This export is no longer available.',
  })
})

test('a final status wins over a stale timeout', () => {
  expect(trayView(tracked({ job: job({ status: 'cancelled' }), isTimedOut: true })).kind).toBe('cancelled')
})
