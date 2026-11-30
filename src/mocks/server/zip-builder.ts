import { type Zippable, zipSync } from 'fflate'

/** Fixed modification time for every entry, so rebuilding a zip gives the same bytes (and ETag). */
export const ZIP_MTIME = new Date('2026-01-01T00:00:00Z')

export interface ZipEntry {
  name: string
  data: Uint8Array
}

// Sizes of the fixed parts of a stored zip (PKZIP APPNOTE 4.3), as fflate writes them:
// no extra fields, no comments, no data descriptors.
const LOCAL_HEADER_BYTES = 30
const CENTRAL_HEADER_BYTES = 46
const END_RECORD_BYTES = 22

const encoder = new TextEncoder()

/** A zip that stores `entries` uncompressed (frames are WebP already), in the given order. */
export function buildStoredZip(entries: ZipEntry[]): Uint8Array {
  const files: Zippable = {}
  for (const { name, data } of entries) files[name] = data
  return zipSync(files, { level: 0, mtime: ZIP_MTIME })
}

/** Exact byte length of buildStoredZip for entries of these sizes, without the data. */
export function storedZipSize(entries: { name: string; size: number }[]): number {
  let total = END_RECORD_BYTES
  for (const { name, size } of entries) {
    const nameBytes = encoder.encode(name).length
    total += LOCAL_HEADER_BYTES + nameBytes + size + CENTRAL_HEADER_BYTES + nameBytes
  }
  return total
}

/** `stone/wrenmoor-sofa_stone_frame-07.webp`: one folder per colour. */
export function zipEntryName(productId: string, variantId: string, index: number): string {
  return `${variantId}/${productId}_${variantId}_frame-${String(index).padStart(2, '0')}.webp`
}
