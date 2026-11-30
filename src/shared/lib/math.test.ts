import { describe, expect, test } from 'vitest'
import { clamp, wrapIndex } from './math'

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
