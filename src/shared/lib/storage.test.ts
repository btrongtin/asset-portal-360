import { expect, test } from 'vitest'
import { createMemoryStorage, readJson, writeJson } from './storage'

test('writeJson and readJson round-trip a value', () => {
  const storage = createMemoryStorage()
  writeJson(storage, 'jobs', { a: [1, 2] })
  expect(readJson(storage, 'jobs', {})).toEqual({ a: [1, 2] })
})

test('readJson returns the fallback for a missing key', () => {
  expect(readJson(createMemoryStorage(), 'missing', 42)).toBe(42)
})

test('readJson returns the fallback for unparsable data', () => {
  const storage = createMemoryStorage()
  storage.setItem('broken', '{not json')
  expect(readJson(storage, 'broken', [])).toEqual([])
})

test('memory storage removes keys', () => {
  const storage = createMemoryStorage()
  storage.setItem('k', 'v')
  storage.removeItem('k')
  expect(storage.getItem('k')).toBeNull()
})
