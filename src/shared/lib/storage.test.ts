import { expect, test, vi } from 'vitest'
import { browserStorage, createMemoryStorage, readJson, removeKeysWithPrefix, writeJson } from './storage'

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

test('removeKeysWithPrefix removes only the matching keys', () => {
  const storage = createMemoryStorage()
  storage.setItem('mock:jobs', '1')
  storage.setItem('mock:idempotency', '2')
  storage.setItem('portal:active-export', '3')
  removeKeysWithPrefix(storage, 'mock:')
  expect(storage.getItem('mock:jobs')).toBeNull()
  expect(storage.getItem('mock:idempotency')).toBeNull()
  expect(storage.getItem('portal:active-export')).toBe('3')
})

test('browserStorage falls back to one shared memory store when localStorage is blocked', () => {
  const blocked = Object.defineProperty({}, 'localStorage', {
    get() {
      throw new Error('SecurityError')
    },
  })
  vi.stubGlobal('window', blocked)
  try {
    browserStorage().setItem('k', 'v')
    expect(browserStorage().getItem('k')).toBe('v')
  } finally {
    vi.unstubAllGlobals()
  }
})
