import { expect, test } from 'vitest'
import { formatBytes, formatDuration, formatPercent } from './format'

test.each([
  [0, '0 B'],
  [950, '950 B'],
  [999, '999 B'],
  // A measured speed is rarely a whole number of bytes.
  [523.4567, '523 B'],
  [999.6, '1 KB'],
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

test.each([
  [20, '20 s'],
  [0.3, '1 s'],
  [59.6, '1 min'],
  [95, '1 min 35 s'],
  [120, '2 min'],
  [3_725, '1 h 2 min'],
])('formatDuration(%d) is %s', (seconds, text) => {
  expect(formatDuration(seconds)).toBe(text)
})

test.each([
  [0, '0%'],
  [0.634, '63%'],
  // Never 100% before the last byte.
  [0.999, '99%'],
  [1, '100%'],
  [1.2, '100%'],
  [-0.1, '0%'],
])('formatPercent(%d) is %s', (ratio, text) => {
  expect(formatPercent(ratio)).toBe(text)
})
