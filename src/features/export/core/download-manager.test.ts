// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { DemoControl } from '@/mocks/control/demo-control'
import type { RequestLog, RequestLogEntry } from '@/mocks/control/request-log'
import { framesManifest } from '@/mocks/data/frames-manifest'
import { createHandlers } from '@/mocks/handlers'
import { createMockNetwork, type MockNetwork } from '@/mocks/network'
import { createMockDb } from '@/mocks/server/db'
import { createExportContent } from '@/mocks/server/export-content'
import { createTestContext, manifestSizedAssetSource } from '@/mocks/server/test-context'
import { type ConnectivityMonitor, withSimulatedOutage } from '@/shared/connectivity/connectivity'
import { createMemoryStorage, type KeyValueStorage } from '@/shared/lib/storage'
import { createStore } from '@/shared/lib/store'
import { createDownloadManager, type DownloadManager } from './download-manager'
import { type DownloadAction, type DownloadState, downloadReducer, initialDownloadState } from './download-reducer'

// web-800 of both colours: a real zip of about 1.5 MB, 0.15 s at the fast speed.
const request = { productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'], preset: 'web-800' }
const MB = 1_000_000

let network: MockNetwork
let control: DemoControl
let log: RequestLog
let storage: KeyValueStorage
let now: number
let browserOnline: ReturnType<typeof createStore<boolean>>
let connectivity: ConnectivityMonitor

beforeEach(async () => {
  now = 1_000_000
  storage = createMemoryStorage()
  const ctx = createTestContext({ storage, now: () => now, assets: manifestSizedAssetSource })
  control = ctx.control
  log = ctx.log
  control.settings.set((s) => ({ ...s, downloadSpeed: 'fast' }))
  browserOnline = createStore(true)
  const browser: ConnectivityMonitor = {
    isOnline: browserOnline.get,
    subscribe: (listener) => browserOnline.subscribe(() => listener(browserOnline.get())),
  }
  connectivity = withSimulatedOutage(browser, control.network)
  network = createMockNetwork(createHandlers(ctx))
  await network.enable()
})

afterEach(async () => {
  await network.disable()
})

const absolute = (path: string) => new URL(path, window.location.href).href

async function readyExport(): Promise<string> {
  const response = await fetch(absolute('/api/exports'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-1' },
    body: JSON.stringify(request),
  })
  const { exportId } = (await response.json()) as { exportId: string }
  now += 10 * 60_000
  return exportId
}

async function sha256(data: Blob | Uint8Array<ArrayBuffer>): Promise<string> {
  const buffer = data instanceof Blob ? await data.arrayBuffer() : data
  return Buffer.from(await crypto.subtle.digest('SHA-256', buffer)).toString('hex')
}

/** SHA-256 of the file the server holds for the job. */
async function expectedHash(exportId: string): Promise<string> {
  const job = createMockDb(storage).getJob(exportId)
  if (!job) throw new Error('no job')
  const body = await createExportContent(manifestSizedAssetSource, framesManifest).body(job)
  return sha256(body.read(0, body.size) as Uint8Array<ArrayBuffer>)
}

interface Harness {
  manager: DownloadManager
  actions: DownloadAction[]
  state: () => DownloadState
  /** Progress values seen, in order. */
  received: number[]
  sleeps: number[]
}

function setup(exportId: string, onAction?: (action: DownloadAction, state: DownloadState) => void): Harness {
  const actions: DownloadAction[] = []
  const received: number[] = []
  const sleeps: number[] = []
  let state = initialDownloadState
  const manager = createDownloadManager({
    url: absolute(`/api/exports/${exportId}/file`),
    connectivity,
    dispatch: (action) => {
      actions.push(action)
      state = downloadReducer(state, action)
      if (action.type === 'progress') received.push(action.received)
      onAction?.(action, state)
    },
    sleep: (ms, signal) => {
      sleeps.push(ms)
      return signal?.aborted ? Promise.reject(signal.reason) : Promise.resolve()
    },
  })
  return { manager, actions, state: () => state, received, sleeps }
}

const fileRequests = (exportId: string): RequestLogEntry[] =>
  log.entries
    .get()
    .filter((entry) => entry.url === `/api/exports/${exportId}/file`)
    .reverse()

const waitForPhase = (h: Harness, phase: DownloadState['phase']) =>
  vi.waitFor(() => expect(h.state().phase).toBe(phase), { timeout: 5000, interval: 5 })

/** Drops the simulated network once more than `bytes` have arrived. */
const dropAfter = (bytes: number) => {
  let dropped = false
  return (action: DownloadAction) => {
    if (!dropped && action.type === 'progress' && action.received > bytes) {
      dropped = true
      control.dropNetwork()
    }
  }
}

describe('createDownloadManager', () => {
  test('downloads the whole file and reports monotonic progress', async () => {
    const id = await readyExport()
    const h = setup(id)
    h.manager.start()
    await waitForPhase(h, 'completed')

    const result = h.manager.takeResult()
    expect(result).not.toBeNull()
    expect(await sha256(result as Blob)).toBe(await expectedHash(id))
    expect(h.state().total).toBe(result?.size)
    expect(h.received.length).toBeGreaterThan(1)
    expect(h.received).toEqual([...h.received].sort((a, b) => a - b))
    expect(h.received.at(-1)).toBe(result?.size)
    expect(fileRequests(id)).toHaveLength(1)
    expect(h.manager.active).toBe(false)
  })

  test('resumes from the received byte after a simulated outage', async () => {
    const id = await readyExport()
    const h = setup(id, dropAfter(MB))
    h.manager.start()
    await waitForPhase(h, 'waiting-for-network')
    const held = h.state().received
    expect(held).toBeGreaterThan(MB)

    control.restoreNetwork()
    await waitForPhase(h, 'completed')

    const requests = fileRequests(id)
    expect(requests).toHaveLength(2)
    expect(requests[1]).toMatchObject({ range: `bytes=${held}-`, ifRange: `"${id}-v0"`, status: 206 })
    expect(await sha256(h.manager.takeResult() as Blob)).toBe(await expectedHash(id))
    expect(h.actions.some((a) => a.type === 'restarted')).toBe(false)
  })

  test('restarts from zero when the server ignores Range', async () => {
    const id = await readyExport()
    control.settings.set((s) => ({ ...s, ignoreRange: true }))
    const h = setup(id, dropAfter(MB))
    h.manager.start()
    await waitForPhase(h, 'waiting-for-network')
    control.restoreNetwork()
    await waitForPhase(h, 'completed')

    expect(h.actions).toContainEqual(expect.objectContaining({ type: 'restarted', reason: 'range-not-supported' }))
    expect(fileRequests(id).map((e) => [e.status, e.range])).toEqual([
      [200, null],
      [200, expect.stringMatching(/^bytes=\d+-$/)],
      [200, null],
    ])
    expect(await sha256(h.manager.takeResult() as Blob)).toBe(await expectedHash(id))
  })

  test('restarts from zero when the file changed', async () => {
    const id = await readyExport()
    // The server publishes a new version while the first transfer is under way, then the network drops.
    const h = setup(id, (action) => {
      if (action.type === 'progress' && action.received > MB && control.fileVersion === 0) {
        control.bumpFileVersion()
        control.dropNetwork()
      }
    })
    h.manager.start()
    await waitForPhase(h, 'waiting-for-network')
    control.restoreNetwork()
    await waitForPhase(h, 'completed')

    expect(h.state().restartReason).toBe('file-changed')
    const requests = fileRequests(id)
    expect(requests[1]).toMatchObject({ ifRange: `"${id}-v0"`, status: 200 })
    expect(requests[2]).toMatchObject({ range: null, status: 200 })
    expect(await sha256(h.manager.takeResult() as Blob)).toBe(await expectedHash(id))
  })

  test('pauses after 3 failed retries while online and resumes on demand', async () => {
    const id = await readyExport()
    // The server stops answering but the browser still reports online: retry with backoff, then pause.
    connectivity = { isOnline: () => true, subscribe: () => () => {} }
    const h = setup(id, dropAfter(MB))
    h.manager.start()
    await waitForPhase(h, 'paused')

    expect(h.sleeps).toEqual([1000, 2000, 4000])
    expect(h.actions.filter((a) => a.type === 'retry-scheduled')).toEqual([
      { type: 'retry-scheduled', attempt: 1 },
      { type: 'retry-scheduled', attempt: 2 },
      { type: 'retry-scheduled', attempt: 3 },
    ])
    expect(fileRequests(id)).toHaveLength(4)
    expect(h.manager.active).toBe(false)
    const held = h.state().received

    control.restoreNetwork()
    h.manager.resume()
    await waitForPhase(h, 'completed')
    expect(fileRequests(id).at(-1)).toMatchObject({ range: `bytes=${held}-`, status: 206 })
    expect(await sha256(h.manager.takeResult() as Blob)).toBe(await expectedHash(id))
  })

  test('cancel aborts and sends no further requests', async () => {
    const id = await readyExport()
    control.settings.set((s) => ({ ...s, downloadSpeed: 'slow' }))
    const h = setup(id)
    h.manager.start()
    await vi.waitFor(() => expect(h.state().received).toBeGreaterThan(0), { timeout: 5000, interval: 5 })
    h.manager.cancel()
    expect(h.state().phase).toBe('cancelled')
    expect(h.manager.active).toBe(false)

    const before = log.entries.get().length
    const receivedAtCancel = h.state().received
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(log.entries.get().length).toBe(before)
    expect(h.state().received).toBe(receivedAtCancel)
    expect(h.manager.takeResult()).toBeNull()
  })

  test('cancel stops reading even when the body ignores the abort signal', async () => {
    // In the browser the mock's Response is built in JS: aborting fetch does not reach its body.
    let pulls = 0
    let cancelled = false
    const body = new ReadableStream<Uint8Array>(
      {
        async pull(controller) {
          pulls++
          await new Promise((resolve) => setTimeout(resolve, 5))
          if (pulls > 40) controller.close()
          else controller.enqueue(new Uint8Array(1000))
        },
        cancel() {
          cancelled = true
        },
      },
      { highWaterMark: 0 },
    )
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body, { headers: { 'Content-Length': '40000' } }))
    const h = setup('any')
    h.manager.start()
    await vi.waitFor(() => expect(h.state().received).toBeGreaterThan(0), { timeout: 2000, interval: 2 })

    h.manager.cancel()
    const pullsAtCancel = pulls
    await new Promise((resolve) => setTimeout(resolve, 100))
    vi.restoreAllMocks()

    expect(cancelled).toBe(true)
    expect(pulls).toBeLessThanOrEqual(pullsAtCancel + 1)
    expect(h.actions.some((a) => a.type === 'completed')).toBe(false)
    expect(h.manager.takeResult()).toBeNull()
  })

  test('a server without an ETag starts over after a break instead of appending the whole file', async () => {
    const file = Uint8Array.from({ length: 10_000 }, (_, i) => i % 251)
    let calls = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      calls++
      // The first answer breaks after 4000 bytes; later ones are whole. Never an ETag.
      const broken = calls === 1
      let sent = 0
      const body = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            if (sent === 0) controller.enqueue(file.slice(0, 4000))
            else if (broken) controller.error(new Error('connection reset'))
            else {
              controller.enqueue(file.slice(4000))
              controller.close()
            }
            sent++
          },
        },
        { highWaterMark: 0 },
      )
      return Promise.resolve(new Response(body, { headers: { 'Content-Length': '10000' } }))
    })
    const h = setup('no-etag')
    h.manager.start()
    await vi.waitFor(() => expect(['completed', 'failed', 'paused']).toContain(h.state().phase), { timeout: 3000 })
    vi.restoreAllMocks()

    expect(h.state().phase).toBe('completed')
    expect(h.state().restartReason).toBe('range-not-supported')
    expect(calls).toBe(2)
    expect(await sha256(h.manager.takeResult() as Blob)).toBe(await sha256(file))
  })

  test('a body longer than its Content-Length completes instead of looping', async () => {
    let calls = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      calls++
      // e.g. a compressed transfer: Content-Length counts fewer bytes than arrive.
      return Promise.resolve(new Response(new Uint8Array(12_000), { headers: { 'Content-Length': '10000', ETag: '"a"' } }))
    })
    const h = setup('overrun')
    h.manager.start()
    await vi.waitFor(() => expect(['completed', 'failed', 'paused']).toContain(h.state().phase), { timeout: 3000 })
    vi.restoreAllMocks()

    expect(h.state().phase).toBe('completed')
    expect(calls).toBe(1)
    expect(h.manager.takeResult()?.size).toBe(12_000)
  })

  test('the finished file is handed over once, then released', async () => {
    const id = await readyExport()
    const h = setup(id)
    h.manager.start()
    await waitForPhase(h, 'completed')
    expect(h.manager.takeResult()).not.toBeNull()
    expect(h.manager.takeResult()).toBeNull()
  })

  test('cancel while waiting for the network stops waiting', async () => {
    const id = await readyExport()
    const h = setup(id, dropAfter(MB))
    h.manager.start()
    await waitForPhase(h, 'waiting-for-network')
    h.manager.cancel()
    control.restoreNetwork()
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(fileRequests(id)).toHaveLength(1)
    expect(h.state().phase).toBe('cancelled')
  })

  test('ignores start() while a download is active', async () => {
    const id = await readyExport()
    const h = setup(id)
    h.manager.start()
    h.manager.start()
    h.manager.resume()
    await waitForPhase(h, 'completed')
    expect(fileRequests(id)).toHaveLength(1)
    expect(h.actions.filter((a) => a.type === 'started')).toHaveLength(1)
  })

  test('a job that is gone fails with a message instead of retrying', async () => {
    const h = setup('missing-job')
    h.manager.start()
    await waitForPhase(h, 'failed')
    expect(h.state().error).toBe('This export is no longer available.')
    expect(h.sleeps).toEqual([])
    expect(h.manager.active).toBe(false)
  })

  test('a server error is retried like a lost connection', async () => {
    const id = await readyExport()
    // One 503, then the real handler.
    let failures = 1
    const original = globalThis.fetch
    const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (failures > 0 && String(input).endsWith('/file')) {
        failures--
        return Promise.resolve(new Response(null, { status: 503 }))
      }
      return original(input, init)
    })
    const h = setup(id)
    h.manager.start()
    await waitForPhase(h, 'completed')
    spy.mockRestore()
    expect(h.sleeps).toEqual([1000])
    expect(await sha256(h.manager.takeResult() as Blob)).toBe(await expectedHash(id))
  })

  describe('answers built by hand', () => {
    const FILE = Uint8Array.from({ length: 10_000 }, (_, i) => i % 251)

    /** A body that sends `bytes` and then either ends or breaks like a lost connection. */
    function body(bytes: Uint8Array<ArrayBuffer>, end: 'close' | 'break' = 'close'): ReadableStream<Uint8Array> {
      let sent = false
      return new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            if (!sent) {
              sent = true
              controller.enqueue(bytes)
            } else if (end === 'break') controller.error(new Error('connection reset'))
            else controller.close()
          },
        },
        { highWaterMark: 0 },
      )
    }

    /** Answers the file requests in order, then fails the test on any extra one. */
    function answer(...responses: Array<() => Response>) {
      let calls = 0
      vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
        const next = responses[calls++]
        return next ? Promise.resolve(next()) : Promise.reject(new Error(`unexpected request ${calls}`))
      })
      return { calls: () => calls }
    }

    afterEach(() => {
      vi.restoreAllMocks()
    })

    const settled = (h: Harness) =>
      vi.waitFor(() => expect(['completed', 'failed', 'paused', 'cancelled']).toContain(h.state().phase), {
        timeout: 3000,
        interval: 2,
      })

    test('a file without Content-Length downloads with an unknown size', async () => {
      const server = answer(() => new Response(body(FILE), { headers: { ETag: '"a"' } }))
      const h = setup('no-length')
      const totals: Array<number | null> = []
      h.manager.start()
      await settled(h)

      for (const action of h.actions) if (action.type === 'size-known') totals.push(action.total)
      expect(totals).toEqual([null])
      expect(h.state()).toMatchObject({ phase: 'completed', total: null, received: FILE.length })
      expect(server.calls()).toBe(1)
      expect(await sha256(h.manager.takeResult() as Blob)).toBe(await sha256(FILE))
    })

    test('a resume answered 416 starts over because the file changed', async () => {
      const server = answer(
        () => new Response(body(FILE.slice(0, 4000), 'break'), { headers: { 'Content-Length': '10000', ETag: '"a"' } }),
        () => new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */3000' } }),
        () => new Response(body(FILE), { headers: { 'Content-Length': '10000', ETag: '"b"' } }),
      )
      const h = setup('shrunk')
      h.manager.start()
      await settled(h)

      expect(h.state()).toMatchObject({ phase: 'completed', restartReason: 'file-changed' })
      expect(server.calls()).toBe(3)
      expect(await sha256(h.manager.takeResult() as Blob)).toBe(await sha256(FILE))
    })

    test('a restart answer that lands after Cancel changes nothing', async () => {
      let releaseBody = () => {}
      const slowToClose = new ReadableStream<Uint8Array>({
        // Closing the refused answer takes a while, and the user cancels meanwhile.
        cancel: () => new Promise<void>((resolve) => (releaseBody = resolve)),
      })
      const server = answer(
        () => new Response(body(FILE.slice(0, 4000), 'break'), { headers: { 'Content-Length': '10000', ETag: '"a"' } }),
        // The server ignored Range: a 200 of the whole file, which the client refuses.
        () => new Response(slowToClose, { headers: { 'Content-Length': '10000', ETag: '"a"' } }),
      )
      const h = setup('cancelled-restart')
      h.manager.start()
      await vi.waitFor(() => expect(server.calls()).toBe(2), { timeout: 3000, interval: 2 })
      await new Promise((resolve) => setTimeout(resolve, 0))

      h.manager.cancel()
      releaseBody()
      await new Promise((resolve) => setTimeout(resolve, 20))

      expect(h.actions.at(-1)).toEqual({ type: 'cancelled' })
      expect(h.state().phase).toBe('cancelled')
      expect(server.calls()).toBe(2)
    })
  })
})
