import { expect, test } from 'vitest'
import { fakeBytes, PRINT_BYTES_PER_IMAGE, seedFromString } from './fake-file'

test('print images are 560 000 bytes each', () => {
  expect(PRINT_BYTES_PER_IMAGE).toBe(560_000)
})

test('the same seed and range give the same bytes', () => {
  expect(fakeBytes(42, 0, 5000)).toEqual(fakeBytes(42, 0, 5000))
})

test('fakeBytes slices agree with the full range', () => {
  const full = fakeBytes(7, 0, 1000)
  expect(fakeBytes(7, 300, 700)).toEqual(full.slice(300))
  // Offsets that do not line up with any internal block size still agree.
  expect(fakeBytes(7, 333, 101)).toEqual(full.slice(333, 434))
})

test('different seeds give different bytes', () => {
  expect(fakeBytes(1, 0, 64)).not.toEqual(fakeBytes(2, 0, 64))
})

test('the bytes are not a trivial pattern', () => {
  const data = fakeBytes(9, 0, 65_536)
  expect(new Set(data).size).toBeGreaterThan(200)
})

test('seedFromString is stable and depends on the text', () => {
  expect(seedFromString('job-1')).toBe(seedFromString('job-1'))
  expect(seedFromString('job-1')).not.toBe(seedFromString('job-2'))
})
