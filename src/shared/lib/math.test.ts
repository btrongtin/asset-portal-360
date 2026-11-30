import { describe, expect, test } from 'vitest'
import { clamp, lerp, smoothstep, wrapIndex } from './math'

describe('wrapIndex', () => {
  test('wraps past the end back to the start', () => {
    expect(wrapIndex(72, 72)).toBe(0)
  })

  test('wraps negative indices from the end', () => {
    expect(wrapIndex(-1, 72)).toBe(71)
    expect(wrapIndex(-145, 72)).toBe(71)
  })
})

describe('clamp', () => {
  test('limits a value to the given range', () => {
    expect(clamp(5, 0, 3)).toBe(3)
    expect(clamp(-1, 0, 3)).toBe(0)
    expect(clamp(2, 0, 3)).toBe(2)
  })
})

describe('lerp', () => {
  test('interpolates between two values', () => {
    expect(lerp(2, 6, 0)).toBe(2)
    expect(lerp(2, 6, 0.25)).toBe(3)
    expect(lerp(2, 6, 1)).toBe(6)
  })
})

describe('smoothstep', () => {
  test('is 0 below the lower edge and 1 above the upper edge', () => {
    expect(smoothstep(0.3, 0.4, 0.1)).toBe(0)
    expect(smoothstep(0.3, 0.4, 0.9)).toBe(1)
  })

  test('is 0.5 halfway between the edges', () => {
    expect(smoothstep(0.3, 0.4, 0.35)).toBeCloseTo(0.5)
  })
})
