import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { unzipSync } from 'fflate'
import { describe, expect, test, vi } from 'vitest'
import { type FrameSize, type FramesManifest, frameAssetPath } from '@/domain/frame-size'
import { framesManifest } from '../data/frames-manifest'
import type { AssetSource } from './asset-source'
import type { StoredJob } from './db'
import { createExportContent, describeExport, parseExportRequest } from './export-content'
import { fakeBytes, PRINT_BYTES_PER_IMAGE, seedFromString } from './fake-file'
import { storedZipSize, zipEntryName } from './zip-builder'

const both = { productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'] }

test('describeExport for web-1600 matches the manifest', () => {
  const entries = (['stone', 'fjord'] as const).flatMap((variant) =>
    framesManifest.variants[variant]['1600'].map((size, index) => ({
      name: zipEntryName('wrenmoor-sofa', variant, index),
      size,
    })),
  )
  expect(describeExport({ ...both, preset: 'web-1600' }, framesManifest)).toEqual({
    fileCount: 144,
    sizeBytes: storedZipSize(entries),
    fileName: 'wrenmoor-sofa_web-1600.zip',
  })
})

test('describeExport for one colour at 800px counts that colour only', () => {
  const entries = framesManifest.variants.fjord['800'].map((size, index) => ({
    name: zipEntryName('wrenmoor-sofa', 'fjord', index),
    size,
  }))
  expect(describeExport({ ...both, variantIds: ['fjord'], preset: 'web-800' }, framesManifest)).toEqual({
    fileCount: 72,
    sizeBytes: storedZipSize(entries),
    fileName: 'wrenmoor-sofa_web-800.zip',
  })
})

test('describeExport for print is demo data at 560 000 bytes per image', () => {
  expect(describeExport({ ...both, preset: 'print-png' }, framesManifest)).toEqual({
    fileCount: 144,
    sizeBytes: 144 * PRINT_BYTES_PER_IMAGE,
    fileName: 'wrenmoor-sofa_print-png_demo-data.bin',
  })
})

// A tiny two-frame manifest with frames whose bytes are known.
const tinyManifest = {
  productId: 'wrenmoor-sofa',
  frameCount: 2,
  variants: {
    stone: { '800': [3, 4], '1600': [5, 6] },
    fjord: { '800': [7, 8], '1600': [9, 10] },
  },
} as unknown as FramesManifest

function tinyAssets(): AssetSource & { reads: number } {
  const source = {
    reads: 0,
    readFrame(variantId: string, size: FrameSize, index: number) {
      source.reads++
      const length = tinyManifest.variants[variantId as 'stone' | 'fjord'][size][index]
      return Promise.resolve(new Uint8Array(length).fill(index + 1))
    },
  }
  return source
}

function job(overrides: Partial<StoredJob>): StoredJob {
  const request = { productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'], preset: 'web-1600' as const }
  const { sizeBytes, fileName, fileCount } = describeExport({ ...request, ...overrides }, tinyManifest)
  return {
    id: 'job-1',
    ...request,
    total: fileCount,
    sizeBytes,
    createdAt: 0,
    msPerImage: 15,
    failAt: null,
    cancelledAt: null,
    fileName,
    ...overrides,
  }
}

test('a web export body is the real zip of the frames, with the estimated size', async () => {
  const content = createExportContent(tinyAssets(), tinyManifest)
  const body = await content.body(job({}))

  const zip = body.read(0, body.size)
  expect(body.size).toBe(job({}).sizeBytes)
  expect(zip.length).toBe(body.size)
  const files = unzipSync(zip)
  expect(Object.keys(files)).toEqual([
    'stone/wrenmoor-sofa_stone_frame-00.webp',
    'stone/wrenmoor-sofa_stone_frame-01.webp',
    'fjord/wrenmoor-sofa_fjord_frame-00.webp',
    'fjord/wrenmoor-sofa_fjord_frame-01.webp',
  ])
  expect(files['fjord/wrenmoor-sofa_fjord_frame-01.webp']).toEqual(new Uint8Array(10).fill(2))
})

test('read returns the requested slice of the file', async () => {
  const body = await createExportContent(tinyAssets(), tinyManifest).body(job({}))
  const whole = body.read(0, body.size)
  expect(body.read(40, 25)).toEqual(whole.slice(40, 65))
})

test('a web export zip is built once per job', async () => {
  const assets = tinyAssets()
  const content = createExportContent(assets, tinyManifest)
  await Promise.all([content.body(job({})), content.body(job({}))])
  await content.body(job({}))
  expect(assets.reads).toBe(4)
})

test('a failed build is not cached', async () => {
  const assets = tinyAssets()
  const readFrame = vi.spyOn(assets, 'readFrame').mockRejectedValueOnce(new Error('frame missing'))
  const content = createExportContent(assets, tinyManifest)

  await expect(content.body(job({}))).rejects.toThrow('frame missing')
  readFrame.mockRestore()
  await expect(content.body(job({}))).resolves.toMatchObject({ size: job({}).sizeBytes })
})

test('a print export body is seeded demo data of the job size', async () => {
  const assets = tinyAssets()
  const printJob = job({ preset: 'print-png' })
  const body = await createExportContent(assets, tinyManifest).body(printJob)

  expect(body.size).toBe(4 * PRINT_BYTES_PER_IMAGE)
  expect(body.read(1000, 64)).toEqual(fakeBytes(seedFromString('job-1'), 1000, 64))
  expect(assets.reads).toBe(0)
})

test('the zip of the real rendered frames is exactly the estimated size', async () => {
  const assetsDir = fileURLToPath(new URL('../../../public/assets/', import.meta.url))
  const disk: AssetSource = {
    readFrame: async (variantId, size, index) =>
      new Uint8Array(await readFile(assetsDir + frameAssetPath('wrenmoor-sofa', variantId as 'stone', size, index))),
  }
  const request = { productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'], preset: 'web-800' as const }
  const { sizeBytes, fileName, fileCount } = describeExport(request, framesManifest)
  const realJob: StoredJob = {
    id: 'job-real',
    ...request,
    total: fileCount,
    sizeBytes,
    createdAt: 0,
    msPerImage: 15,
    failAt: null,
    cancelledAt: null,
    fileName,
  }

  const body = await createExportContent(disk, framesManifest).body(realJob)

  expect(body.size).toBe(sizeBytes)
  expect(Object.keys(unzipSync(body.read(0, body.size)))).toHaveLength(144)
})

describe('parseExportRequest', () => {
  test('accepts a valid request and puts colours in catalogue order', () => {
    expect(
      parseExportRequest({ productId: 'wrenmoor-sofa', variantIds: ['fjord', 'stone', 'fjord'], preset: 'web-800' }, framesManifest),
    ).toEqual({ productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'], preset: 'web-800' })
  })

  test.each([
    ['not an object', 'nope'],
    ['unknown product', { productId: 'chair', variantIds: ['stone'], preset: 'web-800' }],
    ['no colour', { productId: 'wrenmoor-sofa', variantIds: [], preset: 'web-800' }],
    ['unknown colour', { productId: 'wrenmoor-sofa', variantIds: ['pink'], preset: 'web-800' }],
    ['colours not a list', { productId: 'wrenmoor-sofa', variantIds: 'stone', preset: 'web-800' }],
    ['unknown preset', { productId: 'wrenmoor-sofa', variantIds: ['stone'], preset: 'tiff' }],
  ])('rejects %s', (_, value) => {
    expect(parseExportRequest(value, framesManifest)).toBeNull()
  })
})
