// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import type { ExportEstimate, ExportJob } from '@/domain/export'
import { createMemoryStorage } from '@/shared/lib/storage'
import { type DemoControl, PACKAGING_MS_PER_IMAGE } from '../control/demo-control'
import { framesManifest } from '../data/frames-manifest'
import { createMockNetwork, type MockNetwork } from '../network'
import { createMockDb } from '../server/db'
import { describeExport } from '../server/export-content'
import { QUEUED_MS } from '../server/job-progress'
import { createTestContext } from '../server/test-context'
import { createHandlers } from './index'

const request = { productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'], preset: 'web-1600' }

let network: MockNetwork
let storage: ReturnType<typeof createMemoryStorage>
let control: DemoControl
let now: number

beforeEach(async () => {
  storage = createMemoryStorage()
  now = 1_000_000
  const ctx = createTestContext({ storage, now: () => now })
  control = ctx.control
  network = createMockNetwork(createHandlers(ctx))
  await network.enable()
})

afterEach(async () => {
  await network.disable()
})

function api(path: string, init?: RequestInit): Promise<Response> {
  return fetch(new URL(path, window.location.href), init)
}

function postExport(key: string | null, body: unknown = request): Promise<Response> {
  return api('/api/exports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key === null ? {} : { 'Idempotency-Key': key }) },
    body: JSON.stringify(body),
  })
}

async function createExport(key = 'key-1'): Promise<string> {
  const response = await postExport(key)
  expect(response.status).toBe(202)
  return ((await response.json()) as { exportId: string }).exportId
}

async function getJob(id: string): Promise<ExportJob> {
  return (await (await api(`/api/exports/${id}`)).json()) as ExportJob
}

describe('GET /api/exports/estimate', () => {
  test('estimate returns file count and exact size', async () => {
    const response = await api('/api/exports/estimate?productId=wrenmoor-sofa&variantIds=stone,fjord&preset=web-1600')
    expect(response.status).toBe(200)
    const { fileCount, sizeBytes } = describeExport(
      { ...request, preset: 'web-1600' },
      framesManifest,
    )
    expect((await response.json()) as ExportEstimate).toEqual({ fileCount, sizeBytes })
  })

  test('an invalid estimate request is rejected', async () => {
    const response = await api('/api/exports/estimate?productId=wrenmoor-sofa&variantIds=&preset=web-1600')
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: { code: 'invalid_request' } })
  })
})

describe('POST /api/exports', () => {
  test('POST with the same Idempotency-Key returns the same exportId', async () => {
    const first = await createExport('key-1')
    const second = await createExport('key-1')
    expect(second).toBe(first)
    expect(createMockDb(storage).listJobs()).toHaveLength(1)
  })

  test('POST without Idempotency-Key is rejected', async () => {
    const response = await postExport(null)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: { code: 'missing_idempotency_key' } })
    expect(createMockDb(storage).listJobs()).toHaveLength(0)
  })

  test.each([
    ['an unknown preset', { ...request, preset: 'tiff' }],
    ['no colour', { ...request, variantIds: [] }],
  ])('POST with %s is rejected', async (_, body) => {
    const response = await postExport('key-1', body)
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: { code: 'invalid_request' } })
  })

  test('POST with a body that is not JSON is rejected', async () => {
    const response = await api('/api/exports', { method: 'POST', headers: { 'Idempotency-Key': 'k' }, body: '{oops' })
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: { code: 'invalid_request' } })
  })

  test('the job uses the packaging speed set at creation', async () => {
    control.settings.set((s) => ({ ...s, packagingSpeed: 'slow' }))
    const id = await createExport()
    expect(createMockDb(storage).getJob(id)).toMatchObject({
      msPerImage: PACKAGING_MS_PER_IMAGE.slow,
      createdAt: 1_000_000,
      total: 144,
      fileName: 'wrenmoor-sofa_web-1600.zip',
    })
  })
})

describe('GET /api/exports/:id', () => {
  test('job progresses with the clock and becomes ready', async () => {
    control.settings.set((s) => ({ ...s, packagingSpeed: 'fast' }))
    const id = await createExport()
    const msPerImage = PACKAGING_MS_PER_IMAGE.fast

    expect(await getJob(id)).toMatchObject({ status: 'queued', processed: 0, total: 144 })

    now += QUEUED_MS + msPerImage * 50
    expect(await getJob(id)).toMatchObject({ status: 'processing', processed: 50 })

    now += msPerImage * 94
    const { sizeBytes } = describeExport({ ...request, preset: 'web-1600' }, framesManifest)
    expect(await getJob(id)).toEqual({
      id,
      status: 'ready',
      processed: 144,
      total: 144,
      sizeBytes,
      fileName: 'wrenmoor-sofa_web-1600.zip',
    })
  })

  test('an unknown job is 404', async () => {
    const response = await api('/api/exports/nope')
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ error: { code: 'not_found' } })
  })
})

describe('DELETE /api/exports/:id', () => {
  test('DELETE cancels the job', async () => {
    const id = await createExport()
    now += QUEUED_MS + 600

    const response = await api(`/api/exports/${id}`, { method: 'DELETE' })
    expect(response.status).toBe(204)

    now += 60_000
    expect(await getJob(id)).toMatchObject({ status: 'cancelled', processed: 10 })
  })

  test('DELETE of an unknown job is 404', async () => {
    expect((await api('/api/exports/nope', { method: 'DELETE' })).status).toBe(404)
  })
})

describe('demo controls', () => {
  test('failNextPackaging fails exactly one job halfway', async () => {
    control.settings.set((s) => ({ ...s, failNextPackaging: true }))
    const failing = await createExport('key-1')
    const healthy = await createExport('key-2')

    now += 10 * 60_000
    expect(await getJob(failing)).toMatchObject({
      status: 'failed',
      processed: 72,
      error: { code: 'packaging_failed', stage: 'packaging' },
    })
    expect(await getJob(healthy)).toMatchObject({ status: 'ready' })
    expect(control.settings.get().failNextPackaging).toBe(false)
  })

  test('repeating an earlier request does not use up failNextPackaging', async () => {
    const earlier = await createExport('key-1')
    control.settings.set((s) => ({ ...s, failNextPackaging: true }))
    expect(await createExport('key-1')).toBe(earlier)
    const next = await createExport('key-2')

    now += 10 * 60_000
    expect(await getJob(earlier)).toMatchObject({ status: 'ready' })
    expect(await getJob(next)).toMatchObject({ status: 'failed' })
  })

  test('requests fail at network level while the simulated network is down', async () => {
    const id = await createExport()
    control.dropNetwork()

    await expect(api(`/api/exports/${id}`)).rejects.toBeInstanceOf(TypeError)
    await expect(postExport('key-2')).rejects.toBeInstanceOf(TypeError)
    await expect(api(`/api/exports/${id}`, { method: 'DELETE' })).rejects.toBeInstanceOf(TypeError)
    await expect(api('/api/exports/estimate?productId=wrenmoor-sofa&variantIds=stone&preset=web-800')).rejects.toBeInstanceOf(
      TypeError,
    )
    expect(createMockDb(storage).listJobs()).toHaveLength(1)

    control.restoreNetwork()
    expect((await api(`/api/exports/${id}`)).status).toBe(200)
  })
})
