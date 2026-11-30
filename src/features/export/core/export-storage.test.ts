import { expect, test } from 'vitest'
import { createMemoryStorage } from '@/shared/lib/storage'
import {
  type ActiveExport,
  clearActiveExport,
  loadActiveExport,
  markDownloading,
  saveActiveExport,
} from './export-storage'

const entry: ActiveExport = {
  exportId: 'job-1',
  request: { productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'], preset: 'web-1600' },
  downloading: false,
}

test('save then load returns the entry', () => {
  const storage = createMemoryStorage()
  saveActiveExport(storage, entry)
  expect(loadActiveExport(storage)).toEqual(entry)
  expect(storage.getItem('portal:active-export')).not.toBeNull()
})

test('load returns null when nothing is saved', () => {
  expect(loadActiveExport(createMemoryStorage())).toBeNull()
})

test.each([
  ['not JSON', '{oops'],
  ['missing export id', JSON.stringify({ ...entry, exportId: undefined })],
  ['request without colours', JSON.stringify({ ...entry, request: { ...entry.request, variantIds: 'stone' } })],
  ['downloading not a boolean', JSON.stringify({ ...entry, downloading: 'yes' })],
])('broken data (%s) loads as null', (_, raw) => {
  const storage = createMemoryStorage()
  storage.setItem('portal:active-export', raw)
  expect(loadActiveExport(storage)).toBeNull()
})

test('markDownloading updates the saved entry', () => {
  const storage = createMemoryStorage()
  saveActiveExport(storage, entry)
  markDownloading(storage, true)
  expect(loadActiveExport(storage)?.downloading).toBe(true)
})

test('markDownloading does nothing without a saved entry', () => {
  const storage = createMemoryStorage()
  markDownloading(storage, true)
  expect(loadActiveExport(storage)).toBeNull()
})

test('clear removes the entry', () => {
  const storage = createMemoryStorage()
  saveActiveExport(storage, entry)
  clearActiveExport(storage)
  expect(loadActiveExport(storage)).toBeNull()
})
