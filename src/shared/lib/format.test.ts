import { expect, test } from 'vitest'
import { formatBytes } from './format'

test.each([
  [0, '0 B'],
  [950, '950 B'],
  [999, '999 B'],
  [1_000, '1 KB'],
  [1_500, '1.5 KB'],
  [15_234_567, '15.2 MB'],
  [2_000_000, '2 MB'],
  [80_640_000, '80.6 MB'],
  [999_960_000, '1 GB'],
  [2_340_000_000, '2.3 GB'],
])('formatBytes(%d) is %s', (bytes, text) => {
  expect(formatBytes(bytes)).toBe(text)
})
