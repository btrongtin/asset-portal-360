import { describe, expect, test } from 'vitest'
import type { ExportJob } from '@/domain/export'
import { ApiError } from '@/shared/api/http'
import { type DownloadState, initialDownloadState } from './download-reducer'
import { type DownloadSnapshot, type TrackedJob, trayView } from './tray-view'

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

test('a ready job without a size still offers the download, without "0 B"', () => {
  expect(trayView(tracked({ job: job({ status: 'ready', processed: 144 }) }))).toMatchObject({
    kind: 'ready',
    downloadLabel: 'Download',
  })
})

describe('while downloading', () => {
  const ready = tracked({ job: job({ status: 'ready', processed: 144, sizeBytes: 11_000_000, fileName: 'wrenmoor-sofa_web-1600.zip' }) })
  const download = (state: Partial<DownloadState>, speed: number | null = null, etaSeconds: number | null = null): DownloadSnapshot => ({
    state: { ...initialDownloadState, phase: 'downloading', total: 11_000_000, ...state },
    speed,
    etaSeconds,
  })

  test('shows percent, size and time left, with the bytes and speed below', () => {
    expect(trayView(ready, download({ received: 6_930_000 }, 2_000_000, 2))).toEqual({
      kind: 'downloading',
      status: 'transferring',
      text: '63% of 11 MB, about 2 s left',
      detail: '6.9 MB downloaded at 2 MB/s',
      progress: 63,
      note: null,
    })
  })

  test('says nothing about speed or time before it is measured', () => {
    expect(trayView(ready, download({ received: 1_100_000 }))).toMatchObject({
      text: '10% of 11 MB',
      detail: '1.1 MB downloaded',
    })
  })

  test('without a known size it counts bytes and shows an indeterminate bar', () => {
    expect(trayView(ready, download({ total: null, received: 0 }))).toMatchObject({
      text: 'Starting download…',
      progress: null,
    })
    expect(trayView(ready, download({ total: null, received: 7_000_000 }, 2_000_000))).toMatchObject({
      text: '7 MB downloaded at 2 MB/s',
      detail: null,
      progress: null,
    })
  })

  test('a lost connection says where it stopped and that it will resume', () => {
    expect(trayView(ready, download({ phase: 'waiting-for-network', received: 6_930_000 }, 2_000_000, 2))).toMatchObject({
      kind: 'downloading',
      status: 'waiting',
      text: "Connection lost at 63%. Will resume automatically when you're back online.",
      detail: '6.9 MB downloaded',
      progress: 63,
    })
  })

  test('a retry shows its attempt', () => {
    expect(trayView(ready, download({ phase: 'retrying', attempt: 2, received: 5_500_000 }))).toMatchObject({
      status: 'retrying',
      text: 'Retrying… (attempt 2 of 3)',
      progress: 50,
    })
  })

  test.each([
    ['range-not-supported', "Can't resume, restarting from the beginning: the server doesn't support resuming"],
    ['file-changed', "Can't resume, restarting from the beginning: the file changed on the server"],
    ['reloaded', "Download restarted from the beginning — partial data isn't kept after a reload."],
  ] as const)('a restart (%s) says why', (reason, note) => {
    expect(trayView(ready, download({ restartReason: reason, received: 100 }))).toMatchObject({ kind: 'downloading', note })
  })

  test('paused after the retries says where', () => {
    expect(trayView(ready, download({ phase: 'paused', received: 6_930_000 }))).toEqual({
      kind: 'paused',
      text: 'Download paused at 63%.',
      progress: 63,
    })
  })

  test('done names the file', () => {
    expect(trayView(ready, download({ phase: 'completed', received: 11_000_000 }))).toEqual({
      kind: 'downloaded',
      text: 'Downloaded wrenmoor-sofa_web-1600.zip.',
      fileName: 'wrenmoor-sofa_web-1600.zip',
    })
  })

  test('a cancelled download is a cancelled export', () => {
    expect(trayView(ready, download({ phase: 'cancelled', received: 10 }))).toEqual({ kind: 'cancelled', text: 'Export cancelled.' })
  })

  test('a failed download explains it', () => {
    expect(trayView(ready, download({ phase: 'failed', error: 'This export is no longer available.' }))).toEqual({
      kind: 'download-failed',
      text: 'This export is no longer available.',
    })
  })

  test('an idle download leaves the ready view', () => {
    expect(trayView(ready, download({ phase: 'idle' })).kind).toBe('ready')
  })
})

describe('cancelling a download', () => {
  const ready = tracked({ job: job({ status: 'ready', processed: 144, sizeBytes: 100, fileName: 'a.zip' }) })
  const stopped: DownloadSnapshot = {
    state: { ...initialDownloadState, phase: 'cancelled', total: 100, received: 40 },
    speed: null,
    etaSeconds: null,
  }

  test('while the server has not confirmed it, the export is not called cancelled', () => {
    expect(trayView(ready, stopped, 'pending')).toEqual({ kind: 'cancelling', text: 'Cancelling the export…' })
  })

  test('when the server could not be told, it says the export is still there', () => {
    expect(trayView(ready, stopped, 'failed')).toEqual({
      kind: 'cancel-failed',
      text: 'Download stopped. The export is still on the server.',
    })
  })

  test('once the server cancelled the job, it is cancelled', () => {
    expect(trayView(tracked({ job: job({ status: 'cancelled' }) }), stopped, null)).toEqual({
      kind: 'cancelled',
      text: 'Export cancelled.',
    })
  })
})
