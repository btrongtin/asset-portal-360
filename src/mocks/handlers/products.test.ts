// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import type { Product } from '@/domain/product'
import { ApiError, apiFetch } from '@/shared/api/http'
import { createMemoryStorage } from '@/shared/lib/storage'
import { createMockNetwork, type MockNetwork } from '../network'
import { createHandlers } from './index'

let network: MockNetwork

beforeAll(async () => {
  network = createMockNetwork(createHandlers({ storage: createMemoryStorage(), now: () => 0 }))
  await network.enable()
})

afterAll(async () => {
  await network.disable()
})

describe('GET /api/products/:id', () => {
  test('returns the product with its brand', async () => {
    const product = await apiFetch<Product>('/api/products/wrenmoor-sofa')
    expect(product).toMatchObject({ id: 'wrenmoor-sofa', name: 'Wrenmoor Sofa', brand: 'Aldervane' })
  })

  test('returns two variants with 72 urls per size', async () => {
    const { variants } = await apiFetch<Product>('/api/products/wrenmoor-sofa')
    expect(variants.map((v) => [v.id, v.name])).toEqual([
      ['stone', 'Stone'],
      ['fjord', 'Fjord'],
    ])
    for (const variant of variants) {
      expect(variant.frameCount).toBe(72)
      expect(variant.frames['800']).toHaveLength(72)
      expect(variant.frames['1600']).toHaveLength(72)
    }
  })

  test('frame urls point at files listed in the manifest', async () => {
    const { variants } = await apiFetch<Product>('/api/products/wrenmoor-sofa')
    expect(variants[1].frames['1600'][71]).toBe('/assets/wrenmoor-sofa/fjord/1600/frame-71.webp')
    expect(variants[0].frames['800'][0]).toBe('/assets/wrenmoor-sofa/stone/800/frame-00.webp')
  })

  test('lists the three export presets with print marked as demo data', async () => {
    const { exportPresets } = await apiFetch<Product>('/api/products/wrenmoor-sofa')
    expect(exportPresets).toEqual([
      { id: 'web-1600', label: 'Web — WebP 1600px', format: 'webp', isDemoData: false },
      { id: 'web-800', label: 'Web — WebP 800px', format: 'webp', isDemoData: false },
      { id: 'print-png', label: 'Print — PNG originals (demo data)', format: 'png', isDemoData: true },
    ])
  })

  test('unknown product → 404 with error body', async () => {
    const error = await apiFetch('/api/products/nope').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 404, body: { code: 'not_found' } })
  })
})
