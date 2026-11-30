import { unzipSync } from 'fflate'
import { expect, test, vi } from 'vitest'
import { buildStoredZip, storedZipSize, ZIP_MTIME, type ZipEntry, zipEntryName } from './zip-builder'

function bytes(length: number, fill: number): Uint8Array {
  return new Uint8Array(length).fill(fill)
}

const entries: ZipEntry[] = [
  { name: 'stone/wrenmoor-sofa_stone_frame-00.webp', data: bytes(10, 1) },
  { name: 'stone/wrenmoor-sofa_stone_frame-01.webp', data: bytes(2048, 2) },
  { name: 'fjord/wrenmoor-sofa_fjord_frame-00.webp', data: bytes(70_000, 3) },
]

test('the fixed modification time is 2026-01-01', () => {
  expect(ZIP_MTIME.toISOString()).toBe('2026-01-01T00:00:00.000Z')
})

test('storedZipSize equals the real zip length', () => {
  const zip = buildStoredZip(entries)
  expect(storedZipSize(entries.map((e) => ({ name: e.name, size: e.data.length })))).toBe(zip.length)
})

test('storedZipSize of an empty zip is the end record alone', () => {
  expect(storedZipSize([])).toBe(buildStoredZip([]).length)
})

test('building the same zip on another day is byte-identical', () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(new Date('2026-03-04T05:06:08Z'))
    const first = buildStoredZip(entries)
    vi.setSystemTime(new Date('2027-09-10T11:12:14Z'))
    const second = buildStoredZip(entries.map((e) => ({ name: e.name, data: e.data.slice() })))
    expect(second.length).toBe(first.length)
    expect(second.every((byte, i) => byte === first[i])).toBe(true)
  } finally {
    vi.useRealTimers()
  }
})

test('zip unzips to the expected names and bytes, in order', () => {
  const files = unzipSync(buildStoredZip(entries))
  expect(Object.keys(files)).toEqual(entries.map((e) => e.name))
  for (const entry of entries) expect(files[entry.name]).toEqual(entry.data)
})

test('entries are named by colour folder, product, colour and two-digit frame', () => {
  expect(zipEntryName('wrenmoor-sofa', 'stone', 7)).toBe('stone/wrenmoor-sofa_stone_frame-07.webp')
  expect(zipEntryName('wrenmoor-sofa', 'fjord', 71)).toBe('fjord/wrenmoor-sofa_fjord_frame-71.webp')
})
