// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { CreateExportRequest } from '@/domain/export'
import { framesManifest } from '@/mocks/data/frames-manifest'
import { createHandlers } from '@/mocks/handlers'
import { createMockNetwork, type MockNetwork } from '@/mocks/network'
import { describeExport } from '@/mocks/server/export-content'
import { createTestContext } from '@/mocks/server/test-context'
import { ApiError } from '@/shared/api/http'
import { cancelExport, createExport, getEstimate, getExport } from './exports-api'

const request: CreateExportRequest = { productId: 'wrenmoor-sofa', variantIds: ['stone'], preset: 'web-800' }

let network: MockNetwork

beforeEach(async () => {
  network = createMockNetwork(createHandlers(createTestContext()))
  await network.enable()
})

afterEach(async () => {
  await network.disable()
})

test('getEstimate returns the server estimate', async () => {
  const { fileCount, sizeBytes } = describeExport(request, framesManifest)
  await expect(getEstimate(request)).resolves.toEqual({ fileCount, sizeBytes })
})

test('createExport sends the idempotency key', async () => {
  const first = await createExport(request, 'key-1')
  await expect(createExport(request, 'key-1')).resolves.toEqual(first)
  await expect(createExport(request, 'key-2')).resolves.not.toEqual(first)
})

test('getExport and cancelExport talk about the same job', async () => {
  const { exportId } = await createExport(request, 'key-1')
  await expect(cancelExport(exportId)).resolves.toBeUndefined()
  await expect(getExport(exportId)).resolves.toMatchObject({ id: exportId, status: 'cancelled' })
})

test('ids are escaped in the path', async () => {
  await expect(getExport('a/b')).rejects.toBeInstanceOf(ApiError)
})
