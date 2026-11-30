import type { CreateExportRequest } from '@/domain/export'
import type { FrameSize, FramesManifest } from '@/domain/frame-size'
import type { ExportPresetId } from '@/domain/product'
import { VARIANT_IDS, type VariantId } from '@/domain/variant'
import { runWithConcurrency } from '@/shared/lib/async'
import type { AssetSource } from './asset-source'
import type { StoredJob } from './db'
import { fakeBytes, PRINT_BYTES_PER_IMAGE, seedFromString } from './fake-file'
import { buildStoredZip, storedZipSize, type ZipEntry, zipEntryName } from './zip-builder'

/** Frame size each web preset zips; print has no frames (demo data). */
const WEB_FRAME_SIZE: Partial<Record<ExportPresetId, FrameSize>> = { 'web-1600': '1600', 'web-800': '800' }
const PRESET_IDS: readonly ExportPresetId[] = ['web-1600', 'web-800', 'print-png']

const FRAME_READ_CONCURRENCY = 6
/** Built zips kept in memory (each holds the whole file). */
const ZIP_CACHE_SIZE = 2

export interface ExportDescription {
  fileCount: number
  sizeBytes: number
  fileName: string
}

/** The bytes of an export file, readable in slices for streaming and Range requests. */
export interface ExportBody {
  size: number
  read(start: number, length: number): Uint8Array
}

export interface ExportContent {
  /** The job's file. A web zip is built on first use and shared by later requests. */
  body(job: StoredJob): Promise<ExportBody>
}

interface FrameRef {
  variantId: string
  index: number
  name: string
  size: number
}

function frameRefs(productId: string, variantIds: string[], size: FrameSize, manifest: FramesManifest): FrameRef[] {
  return variantIds.flatMap((variantId) =>
    manifest.variants[variantId as VariantId][size].map((bytes, index) => ({
      variantId,
      index,
      name: zipEntryName(productId, variantId, index),
      size: bytes,
    })),
  )
}

/**
 * A valid export request, or null. Colours are de-duplicated and put in
 * catalogue order, so the same selection always gives the same file.
 */
export function parseExportRequest(value: unknown, manifest: FramesManifest): CreateExportRequest | null {
  if (typeof value !== 'object' || value === null) return null
  const { productId, variantIds, preset } = value as Record<string, unknown>
  if (productId !== manifest.productId) return null
  if (!PRESET_IDS.includes(preset as ExportPresetId)) return null
  if (!Array.isArray(variantIds) || variantIds.length === 0) return null
  if (!variantIds.every((id) => VARIANT_IDS.includes(id as VariantId))) return null
  return {
    productId,
    variantIds: VARIANT_IDS.filter((id) => variantIds.includes(id)),
    preset: preset as ExportPresetId,
  }
}

/**
 * File count, exact size and file name of an export. The estimate endpoint and
 * the job both use this, so the estimate always equals the download's Content-Length.
 */
export function describeExport(req: CreateExportRequest, manifest: FramesManifest): ExportDescription {
  const frameSize = WEB_FRAME_SIZE[req.preset]
  const fileCount = req.variantIds.length * manifest.frameCount
  if (frameSize === undefined) {
    return {
      fileCount,
      sizeBytes: fileCount * PRINT_BYTES_PER_IMAGE,
      fileName: `${req.productId}_${req.preset}_demo-data.bin`,
    }
  }
  return {
    fileCount,
    sizeBytes: storedZipSize(frameRefs(req.productId, req.variantIds, frameSize, manifest)),
    fileName: `${req.productId}_${req.preset}.zip`,
  }
}

async function buildZipBody(
  job: StoredJob,
  frameSize: FrameSize,
  assets: AssetSource,
  manifest: FramesManifest,
): Promise<ExportBody> {
  const refs = frameRefs(job.productId, job.variantIds, frameSize, manifest)
  const entries: ZipEntry[] = new Array<ZipEntry>(refs.length)
  await runWithConcurrency(
    refs.map((ref, position) => ({ ref, position })),
    FRAME_READ_CONCURRENCY,
    async ({ ref, position }) => {
      entries[position] = { name: ref.name, data: await assets.readFrame(ref.variantId, frameSize, ref.index) }
    },
    new AbortController().signal,
  )
  const zip = buildStoredZip(entries)
  return { size: zip.length, read: (start, length) => zip.slice(start, start + length) }
}

/** Export file contents: a real zip of the frames for web presets, seeded demo data for print. */
export function createExportContent(assets: AssetSource, manifest: FramesManifest): ExportContent {
  // Insertion-ordered, so the first key is the oldest build.
  const zips = new Map<string, Promise<ExportBody>>()

  return {
    body(job) {
      const frameSize = WEB_FRAME_SIZE[job.preset]
      if (frameSize === undefined) {
        const seed = seedFromString(job.id)
        return Promise.resolve({ size: job.sizeBytes, read: (start, length) => fakeBytes(seed, start, length) })
      }

      const cached = zips.get(job.id)
      if (cached) return cached
      const building = buildZipBody(job, frameSize, assets, manifest)
      zips.set(job.id, building)
      if (zips.size > ZIP_CACHE_SIZE) zips.delete(zips.keys().next().value as string)
      // A failed build (a frame did not load) is retried on the next request.
      building.catch(() => {
        if (zips.get(job.id) === building) zips.delete(job.id)
      })
      return building
    },
  }
}
