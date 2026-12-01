// @vitest-environment jsdom
import { onlineManager } from '@tanstack/react-query'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { http } from 'msw/http'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { Providers } from '@/app/providers'
import { createQueryClient } from '@/app/query-client'
import type { CreateExportRequest } from '@/domain/export'
import type { DemoControl } from '@/mocks/control/demo-control'
import { createHandlers } from '@/mocks/handlers'
import { createMockNetwork, type MockNetwork } from '@/mocks/network'
import { createTestContext } from '@/mocks/server/test-context'
import { sleep } from '@/shared/lib/async'
import { createExport } from './exports-api'
import { useExportJob } from './use-export-job'

const request: CreateExportRequest = { productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'], preset: 'web-1600' }
/** Far enough past createdAt for any packaging speed to finish 144 images. */
const LONG_AFTER = 10 * 60_000

let network: MockNetwork
let control: DemoControl
let now: number
let jobRequests: number
/** Answers a job poll instead of the mock server while set. */
let override: (() => Response | undefined) | null

beforeEach(async () => {
  now = 1_000_000
  jobRequests = 0
  override = null
  const ctx = createTestContext({ now: () => now })
  control = ctx.control
  control.settings.set((s) => ({ ...s, packagingSpeed: 'fast' }))
  // Counts job polls, then falls through to the real handler.
  const countPolls = http.get('/api/exports/:id', ({ params }) => {
    if (params.id === 'estimate') return undefined
    jobRequests++
    return override?.()
  })
  network = createMockNetwork([countPolls, ...createHandlers(ctx)])
  await network.enable()
})

afterEach(async () => {
  cleanup()
  await network.disable()
})

function wrapper({ children }: { children: ReactNode }) {
  return <Providers client={createQueryClient()}>{children}</Providers>
}

async function startJob(): Promise<string> {
  return (await createExport(request, crypto.randomUUID())).exportId
}

test('polls until the job is ready then stops', async () => {
  const exportId = await startJob()
  const { result } = renderHook(() => useExportJob(exportId, { intervalMs: 20 }), { wrapper })

  await waitFor(() => expect(result.current.job?.status).toBe('queued'))
  now += LONG_AFTER
  await waitFor(() => expect(result.current.job).toMatchObject({ status: 'ready', processed: 144 }))

  const pollsAtReady = jobRequests
  await sleep(150)
  expect(jobRequests).toBe(pollsAtReady)
})

test('reports processed images as the job advances', async () => {
  const exportId = await startJob()
  const { result } = renderHook(() => useExportJob(exportId, { intervalMs: 20 }), { wrapper })

  now += 500 + 15 * 30
  await waitFor(() => expect(result.current.job).toMatchObject({ status: 'processing', processed: 30, total: 144 }))
})

test('treats network errors while polling as transient', async () => {
  const exportId = await startJob()
  const { result } = renderHook(() => useExportJob(exportId, { intervalMs: 20 }), { wrapper })
  now += 600
  await waitFor(() => expect(result.current.job?.status).toBe('processing'))

  control.dropNetwork()
  await waitFor(() => expect(result.current.isWaitingForNetwork).toBe(true))
  expect(result.current.job?.status).toBe('processing')
  expect(result.current.error).toBeNull()

  // Polling goes on while the network is down…
  const pollsWhileDown = jobRequests
  await sleep(100)
  expect(jobRequests).toBeGreaterThan(pollsWhileDown)

  // …and picks the job up again once it is back.
  now += LONG_AFTER
  control.restoreNetwork()
  await waitFor(() => expect(result.current.job?.status).toBe('ready'))
  expect(result.current.isWaitingForNetwork).toBe(false)
})

test('a browser that goes offline also counts as waiting for the network', async () => {
  const exportId = await startJob()
  const { result } = renderHook(() => useExportJob(exportId, { intervalMs: 20 }), { wrapper })
  now += 600
  await waitFor(() => expect(result.current.job?.status).toBe('processing'))

  try {
    // TanStack pauses queries while the browser reports offline, so no request fails.
    act(() => onlineManager.setOnline(false))
    now += LONG_AFTER
    await waitFor(() => expect(result.current.isWaitingForNetwork).toBe(true))
    expect(result.current.job?.status).toBe('processing')
  } finally {
    act(() => onlineManager.setOnline(true))
  }
  await waitFor(() => expect(result.current.job?.status).toBe('ready'))
  expect(result.current.isWaitingForNetwork).toBe(false)
})

test('times out with isTimedOut and stops polling', async () => {
  control.settings.set((s) => ({ ...s, packagingSpeed: 'slow' }))
  const exportId = await startJob()
  const { result } = renderHook(() => useExportJob(exportId, { intervalMs: 20, timeoutMs: 50 }), { wrapper })

  await waitFor(() => expect(result.current.isTimedOut).toBe(true))
  const pollsAtTimeout = jobRequests
  await sleep(100)
  expect(jobRequests).toBe(pollsAtTimeout)
  expect(result.current.job?.status).toBe('queued')
})

test('retry after a timeout polls the same job again', async () => {
  control.settings.set((s) => ({ ...s, packagingSpeed: 'slow' }))
  const exportId = await startJob()
  const { result } = renderHook(() => useExportJob(exportId, { intervalMs: 20, timeoutMs: 50 }), { wrapper })
  await waitFor(() => expect(result.current.isTimedOut).toBe(true))

  now += LONG_AFTER
  act(() => result.current.retry())

  expect(result.current.isTimedOut).toBe(false)
  await waitFor(() => expect(result.current.job).toMatchObject({ id: exportId, status: 'ready' }))
})

test('retry starts a fresh timeout', async () => {
  control.settings.set((s) => ({ ...s, packagingSpeed: 'slow' }))
  const exportId = await startJob()
  const { result } = renderHook(() => useExportJob(exportId, { intervalMs: 20, timeoutMs: 50 }), { wrapper })
  await waitFor(() => expect(result.current.isTimedOut).toBe(true))

  act(() => result.current.retry())
  expect(result.current.isTimedOut).toBe(false)
  // The job is still slow, so the new round times out too.
  await waitFor(() => expect(result.current.isTimedOut).toBe(true))
})

test('a job the server no longer knows stops polling with the error', async () => {
  const { result } = renderHook(() => useExportJob('gone', { intervalMs: 20 }), { wrapper })

  await waitFor(() => expect(result.current.error).toMatchObject({ status: 404 }))
  expect(result.current.isWaitingForNetwork).toBe(false)
  const pollsAtError = jobRequests
  await sleep(100)
  expect(jobRequests).toBe(pollsAtError)
})

test('does nothing without an export id', async () => {
  const { result } = renderHook(() => useExportJob(null, { intervalMs: 20 }), { wrapper })
  await sleep(60)
  expect(jobRequests).toBe(0)
  expect(result.current).toMatchObject({ job: undefined, isWaitingForNetwork: false, isTimedOut: false, error: null })
})

test('stops polling on unmount', async () => {
  const exportId = await startJob()
  const { result, unmount } = renderHook(() => useExportJob(exportId, { intervalMs: 20 }), { wrapper })
  await waitFor(() => expect(result.current.job).toBeDefined())

  unmount()
  const pollsAtUnmount = jobRequests
  await sleep(100)
  expect(jobRequests).toBe(pollsAtUnmount)
})

test('a refused poll other than 404 or 410 keeps polling', async () => {
  const exportId = await startJob()
  let refusals = 3
  override = () => (refusals-- > 0 ? new Response(null, { status: 429 }) : undefined)
  now += LONG_AFTER
  const { result } = renderHook(() => useExportJob(exportId, { intervalMs: 20 }), { wrapper })

  await waitFor(() => expect(result.current.job?.status).toBe('ready'))
  expect(result.current.error).toBeNull()
})

test('an unreadable answer keeps polling', async () => {
  const exportId = await startJob()
  let broken = 2
  override = () => (broken-- > 0 ? new Response('<html>portal</html>', { status: 200 }) : undefined)
  now += LONG_AFTER
  const { result } = renderHook(() => useExportJob(exportId, { intervalMs: 20 }), { wrapper })

  await waitFor(() => expect(result.current.job?.status).toBe('ready'))
  expect(result.current.error).toBeNull()
})

test('410 also means the job is gone', async () => {
  override = () => new Response(null, { status: 410 })
  const { result } = renderHook(() => useExportJob('expired', { intervalMs: 20 }), { wrapper })
  await waitFor(() => expect(result.current.error).toMatchObject({ status: 410 }))
})

test('the timeout does not count while the network is down', async () => {
  control.settings.set((s) => ({ ...s, packagingSpeed: 'slow' }))
  const exportId = await startJob()
  control.dropNetwork()
  const { result } = renderHook(() => useExportJob(exportId, { intervalMs: 20, timeoutMs: 150 }), { wrapper })
  await waitFor(() => expect(result.current.isWaitingForNetwork).toBe(true))

  await sleep(300)
  expect(result.current.isTimedOut).toBe(false)

  control.restoreNetwork()
  await waitFor(() => expect(result.current.isWaitingForNetwork).toBe(false))
  await waitFor(() => expect(result.current.isTimedOut).toBe(true))
})
