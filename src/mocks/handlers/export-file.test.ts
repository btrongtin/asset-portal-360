// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { ExportJob } from '@/domain/export'
import { createMemoryStorage } from '@/shared/lib/storage'
import type { DemoControl } from '../control/demo-control'
import type { RequestLog } from '../control/request-log'
import { createMockNetwork, type MockNetwork } from '../network'
import { createTestContext, manifestSizedAssetSource } from '../server/test-context'
import { createHandlers } from './index'

// web-800 of both colours: about 1.5 MB, a fraction of a second at the fast speed.
const request = { productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'], preset: 'web-800' }

let network: MockNetwork
let control: DemoControl
let log: RequestLog
let now: number

beforeEach(async () => {
  now = 1_000_000
  const ctx = createTestContext({ storage: createMemoryStorage(), now: () => now, assets: manifestSizedAssetSource })
  control = ctx.control
  log = ctx.log
  control.settings.set((s) => ({ ...s, downloadSpeed: 'fast' }))
  network = createMockNetwork(createHandlers(ctx))
  await network.enable()
})

afterEach(async () => {
  await network.disable()
})

function api(path: string, init?: RequestInit): Promise<Response> {
  return fetch(new URL(path, window.location.href), init)
}

async function createExport(): Promise<string> {
  const response = await api('/api/exports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-1' },
    body: JSON.stringify(request),
  })
  return ((await response.json()) as { exportId: string }).exportId
}

async function readyExport(): Promise<{ id: string; size: number; fileName: string }> {
  const id = await createExport()
  now += 10 * 60_000
  const job = (await (await api(`/api/exports/${id}`)).json()) as ExportJob
  expect(job.status).toBe('ready')
  return { id, size: job.sizeBytes ?? 0, fileName: job.fileName ?? '' }
}

const bytesOf = async (response: Response) => new Uint8Array(await response.arrayBuffer())

test('409 until the job is ready', async () => {
  const id = await createExport()
  const response = await api(`/api/exports/${id}/file`)
  expect(response.status).toBe(409)
  expect(await response.json()).toMatchObject({ error: { code: 'not_ready', stage: 'download' } })
})

test('an unknown job is 404', async () => {
  expect((await api('/api/exports/nope/file')).status).toBe(404)
})

test('200 with Content-Length, ETag, Accept-Ranges and Content-Disposition', async () => {
  const { id, size, fileName } = await readyExport()
  const response = await api(`/api/exports/${id}/file`)
  expect(response.status).toBe(200)
  expect(response.headers.get('Content-Length')).toBe(String(size))
  expect(response.headers.get('Accept-Ranges')).toBe('bytes')
  expect(response.headers.get('ETag')).toBe(`"${id}-v0"`)
  expect(response.headers.get('Content-Type')).toBe('application/zip')
  expect(response.headers.get('Content-Disposition')).toBe(`attachment; filename="${fileName}"`)
  const body = await bytesOf(response)
  expect(body.length).toBe(size)
  // A zip starts with a local file header.
  expect([...body.subarray(0, 4)]).toEqual([0x50, 0x4b, 0x03, 0x04])
})

test('Range with matching If-Range returns 206 from byte N', async () => {
  const { id, size } = await readyExport()
  const full = await bytesOf(await api(`/api/exports/${id}/file`))
  const response = await api(`/api/exports/${id}/file`, { headers: { Range: 'bytes=500-', 'If-Range': `"${id}-v0"` } })
  expect(response.status).toBe(206)
  expect(response.headers.get('Content-Range')).toBe(`bytes 500-${size - 1}/${size}`)
  expect(response.headers.get('Content-Length')).toBe(String(size - 500))
  expect(await bytesOf(response)).toEqual(full.subarray(500))
})

test('Range without If-Range also returns 206', async () => {
  const { id } = await readyExport()
  const response = await api(`/api/exports/${id}/file`, { headers: { Range: 'bytes=10-' } })
  expect(response.status).toBe(206)
  await response.body?.cancel()
})

test('mismatched If-Range returns the full file with 200', async () => {
  const { id, size } = await readyExport()
  const response = await api(`/api/exports/${id}/file`, { headers: { Range: 'bytes=500-', 'If-Range': '"other"' } })
  expect(response.status).toBe(200)
  expect(response.headers.get('Content-Range')).toBeNull()
  expect((await bytesOf(response)).length).toBe(size)
})

test('ignoreRange returns 200 even with Range', async () => {
  const { id, size } = await readyExport()
  control.settings.set((s) => ({ ...s, ignoreRange: true }))
  const response = await api(`/api/exports/${id}/file`, { headers: { Range: 'bytes=500-', 'If-Range': `"${id}-v0"` } })
  expect(response.status).toBe(200)
  expect((await bytesOf(response)).length).toBe(size)
})

test('a Range past the end is 416', async () => {
  const { id, size } = await readyExport()
  const response = await api(`/api/exports/${id}/file`, { headers: { Range: `bytes=${size}-` } })
  expect(response.status).toBe(416)
  expect(response.headers.get('Content-Range')).toBe(`bytes */${size}`)
})

test('bumpFileVersion changes the ETag', async () => {
  const { id } = await readyExport()
  control.bumpFileVersion()
  const response = await api(`/api/exports/${id}/file`, { headers: { Range: 'bytes=500-', 'If-Range': `"${id}-v0"` } })
  expect(response.headers.get('ETag')).toBe(`"${id}-v1"`)
  expect(response.status).toBe(200)
  await response.body?.cancel()
})

test('with "file changes mid-download" on, the ETag changes during each transfer', async () => {
  const { id } = await readyExport()
  control.settings.set((s) => ({ ...s, fileChangesMidDownload: true }))
  const first = await api(`/api/exports/${id}/file`)
  expect(first.headers.get('ETag')).toBe(`"${id}-v0"`)
  await bytesOf(first)
  const second = await api(`/api/exports/${id}/file`, { headers: { Range: 'bytes=500-', 'If-Range': `"${id}-v0"` } })
  expect(second.status).toBe(200)
  expect(second.headers.get('ETag')).toBe(`"${id}-v1"`)
  await bytesOf(second)
  expect(control.fileVersion).toBe(2)
})

test('the file request fails at network level while the simulated network is down', async () => {
  const { id } = await readyExport()
  control.dropNetwork()
  await expect(api(`/api/exports/${id}/file`)).rejects.toThrow()
  expect(log.entries.get()[0]).toMatchObject({ url: `/api/exports/${id}/file`, status: 'network-error' })
})

test('with "file requests fail" on, the file endpoint answers 503', async () => {
  const { id } = await readyExport()
  control.settings.set((s) => ({ ...s, failFileRequests: true }))
  const response = await api(`/api/exports/${id}/file`, { headers: { Range: 'bytes=500-', 'If-Range': `"${id}-v0"` } })
  expect(response.status).toBe(503)
  expect(await response.json()).toMatchObject({ error: { stage: 'download' } })
})

test('a running transfer breaks where it is when file requests start failing', async () => {
  const { id, size } = await readyExport()
  control.settings.set((s) => ({ ...s, downloadSpeed: 'slow' }))
  const response = await api(`/api/exports/${id}/file`)
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  let received = (await reader.read()).value?.length ?? 0
  control.settings.set((s) => ({ ...s, failFileRequests: true }))
  await expect(
    (async () => {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) return
        received += value.length
      }
    })(),
  ).rejects.toThrow()
  expect(received).toBeLessThan(size)
})

test('logs range headers and streamed bytes', async () => {
  const { id, size } = await readyExport()
  const response = await api(`/api/exports/${id}/file`, { headers: { Range: 'bytes=500-', 'If-Range': `"${id}-v0"` } })
  expect(log.entries.get()[0]).toMatchObject({
    method: 'GET',
    url: `/api/exports/${id}/file`,
    status: 206,
    range: 'bytes=500-',
    ifRange: `"${id}-v0"`,
  })
  await bytesOf(response)
  expect(log.entries.get()[0].bytes).toBe(size - 500)
})

test('every API request is logged with its status', async () => {
  const id = await createExport()
  await api(`/api/exports/${id}`)
  await api('/api/products/nope')
  const entries = log.entries.get()
  expect(entries.map((e) => [e.method, e.url, e.status])).toEqual([
    ['GET', '/api/products/nope', 404],
    ['GET', `/api/exports/${id}`, 200],
    ['POST', '/api/exports', 202],
  ])
  expect(entries[1].bytes).toBeGreaterThan(0)
})
