// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { ExportJob } from '@/domain/export'
import type { DemoControl } from '@/mocks/control/demo-control'
import type { RequestLog } from '@/mocks/control/request-log'
import { createHandlers } from '@/mocks/handlers'
import { createMockNetwork, type MockNetwork } from '@/mocks/network'
import { createTestContext, manifestSizedAssetSource } from '@/mocks/server/test-context'
import { ConnectivityProvider } from '@/shared/connectivity/ConnectivityProvider'
import { withSimulatedOutage } from '@/shared/connectivity/connectivity'
import { browserStorage } from '@/shared/lib/storage'
import { loadActiveExport, saveActiveExport } from '../core/export-storage'
import { useDownload } from './use-download'

const request = { productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'], preset: 'web-800' as const }

let network: MockNetwork
let control: DemoControl
let log: RequestLog
let now: number
let saved: { blob: Blob; fileName: string }[]
let hook: { current: ReturnType<typeof useDownload> } | null

beforeEach(async () => {
  localStorage.clear()
  now = 1_000_000
  saved = []
  hook = null
  const ctx = createTestContext({ now: () => now, assets: manifestSizedAssetSource })
  control = ctx.control
  log = ctx.log
  control.settings.set((s) => ({ ...s, downloadSpeed: 'fast' }))
  network = createMockNetwork(createHandlers(ctx))
  await network.enable()

  // jsdom has no object URLs; record what would be saved instead.
  const blobs = new Map<string, Blob>()
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: (blob: Blob) => {
      const url = `blob:test/${blobs.size}`
      blobs.set(url, blob)
      return url
    },
    revokeObjectURL: () => {},
  }))
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ blob: blobs.get(this.href) as Blob, fileName: this.download })
  })
})

afterEach(async () => {
  hook?.current.cancel()
  vi.useRealTimers()
  cleanup()
  vi.restoreAllMocks()
  await network.disable()
})

function wrapper({ children }: { children: ReactNode }) {
  const browser = { isOnline: () => true, subscribe: () => () => {} }
  return <ConnectivityProvider monitor={withSimulatedOutage(browser, control.network)}>{children}</ConnectivityProvider>
}

/** Creates a job, moves the clock past packaging and returns it as the API reports it. */
async function readyJob(): Promise<ExportJob> {
  const base = window.location.href
  const created = await fetch(new URL('/api/exports', base), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify(request),
  })
  const { exportId } = (await created.json()) as { exportId: string }
  now += 10 * 60_000
  const job = (await (await fetch(new URL(`/api/exports/${exportId}`, base))).json()) as ExportJob
  saveActiveExport(browserStorage(), { exportId, request, downloading: false })
  return job
}

function render(job: ExportJob | undefined, restartAfterReload = false) {
  const rendered = renderHook(() => useDownload(job, { restartAfterReload }), { wrapper })
  hook = rendered.result
  return rendered.result
}

const fileRequests = (id: string) => log.entries.get().filter((e) => e.url === `/api/exports/${id}/file`).reverse()

test('downloads the ready job, saves it under its file name and forgets the export', async () => {
  const job = await readyJob()
  const result = render(job)
  expect(result.current.snapshot.state.phase).toBe('idle')

  act(() => result.current.start())
  expect(loadActiveExport(browserStorage())?.downloading).toBe(true)
  await waitFor(() => expect(result.current.snapshot.state.phase).toBe('completed'), { timeout: 5000 })

  expect(saved).toHaveLength(1)
  expect(saved[0].fileName).toBe(job.fileName)
  expect(saved[0].blob.size).toBe(job.sizeBytes)
  expect(saved[0].blob.type).toBe('application/zip')
  expect(loadActiveExport(browserStorage())).toBeNull()
  expect(result.current.active).toBe(false)
})

test('nothing can start before the job is ready', async () => {
  const result = render(undefined)
  act(() => result.current.start())
  expect(result.current.snapshot.state.phase).toBe('idle')
  expect(log.entries.get()).toEqual([])
})

test('a reload during a download restarts from zero and says so', async () => {
  const job = await readyJob()
  saveActiveExport(browserStorage(), { exportId: job.id, request, downloading: true })
  const result = render(job, true)

  await waitFor(() => expect(result.current.snapshot.state.restartReason).toBe('reloaded'))
  await waitFor(() => expect(result.current.snapshot.state.phase).toBe('completed'), { timeout: 5000 })
  const requests = fileRequests(job.id)
  expect(requests).toHaveLength(1)
  expect(requests[0]).toMatchObject({ range: null, ifRange: null, status: 200 })
  expect(saved).toHaveLength(1)
})

test('cancel stops the transfer and the export is no longer marked downloading', async () => {
  control.settings.set((s) => ({ ...s, downloadSpeed: 'slow' }))
  const job = await readyJob()
  const result = render(job)
  act(() => result.current.start())
  await waitFor(() => expect(result.current.snapshot.state.received).toBeGreaterThan(0))

  act(() => result.current.cancel())
  expect(result.current.snapshot.state.phase).toBe('cancelled')
  expect(loadActiveExport(browserStorage())?.downloading).toBe(false)
  expect(saved).toEqual([])
})

test('speed and time left come from the bytes that arrived', async () => {
  control.settings.set((s) => ({ ...s, downloadSpeed: 'slow' }))
  const job = await readyJob()
  const result = render(job)
  act(() => result.current.start())
  expect(result.current.snapshot.speed).toBeNull()

  await waitFor(() => expect(result.current.snapshot.speed).not.toBeNull(), { timeout: 3000 })
  const { speed, etaSeconds, state } = result.current.snapshot
  // The mock streams at 0.5 MB/s.
  expect(speed).toBeGreaterThan(350_000)
  expect(speed).toBeLessThan(650_000)
  expect(etaSeconds).toBeCloseTo(((state.total ?? 0) - state.received) / (speed ?? 1), 5)
})

test('a lost connection shows no speed while it waits', async () => {
  const job = await readyJob()
  const result = render(job)
  let dropped = false
  control.settings.set((s) => ({ ...s, downloadSpeed: 'slow' }))
  act(() => result.current.start())
  await waitFor(() => expect(result.current.snapshot.state.received).toBeGreaterThan(300_000), { timeout: 3000 })
  act(() => {
    dropped = true
    control.dropNetwork()
  })
  await waitFor(() => expect(result.current.snapshot.state.phase).toBe('waiting-for-network'))
  expect(dropped).toBe(true)
  expect(result.current.snapshot.speed).toBeNull()
  expect(result.current.snapshot.etaSeconds).toBeNull()
})

/** Polls with real timeouts until `done()` holds. */
async function until(done: () => boolean, timeoutMs = 2000): Promise<void> {
  for (let waited = 0; !done(); waited += 5) {
    if (waited > timeoutMs) throw new Error('condition not reached')
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)))
  }
}

test('a stall without an error slows the speed, then stops showing a speed and a time left', async () => {
  // Only the clock the speed is read with and its once-a-second refresh are simulated
  // (so Testing Library's waitFor, which polls with setInterval, is not used here).
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
  let push: (bytes: number) => void = () => {}
  const body = new ReadableStream<Uint8Array>({ start: (controller) => void (push = (n) => controller.enqueue(new Uint8Array(n))) })
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(body, { headers: { 'Content-Length': '10000000', ETag: '"stall"' } }),
  )
  const job: ExportJob = { id: 'stall', status: 'ready', processed: 1, total: 1, sizeBytes: 10_000_000, fileName: 'stall.zip' }
  const result = render(job)
  act(() => result.current.start())

  // 0.5 MB/s for two seconds…
  for (let i = 1; i <= 20; i++) {
    push(50_000)
    await until(() => result.current.snapshot.state.received === i * 50_000)
    act(() => vi.advanceTimersByTime(100))
  }
  const flowing = result.current.snapshot
  expect(flowing.speed).toBeGreaterThan(400_000)

  // …then nothing, and no error either.
  act(() => vi.advanceTimersByTime(1500))
  const stalling = result.current.snapshot
  expect(stalling.speed).toBeLessThan(flowing.speed ?? 0)
  expect(stalling.etaSeconds).toBeGreaterThan(flowing.etaSeconds ?? Infinity)

  act(() => vi.advanceTimersByTime(2000))
  expect(result.current.snapshot).toMatchObject({ speed: null, etaSeconds: null })
  expect(result.current.snapshot.state).toMatchObject({ phase: 'downloading', received: 1_000_000 })
})
