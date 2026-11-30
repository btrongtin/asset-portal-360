import { describe, expect, test } from 'vitest'
import { fabricWeight, tintPixel } from './fabric-mask.ts'

const FJORD: [number, number, number] = [0.24, 0.35, 0.45]

describe('fabricWeight', () => {
  test('treats light greige fabric as fabric', () => {
    expect(fabricWeight(0.7, 0.67, 0.63)).toBeGreaterThan(0.9)
  })

  test('treats dark brown wood as not fabric', () => {
    expect(fabricWeight(0.18, 0.09, 0.05)).toBeLessThan(0.05)
  })
})

describe('tintPixel', () => {
  test('turns fabric blue', () => {
    const out = tintPixel([0.7, 0.67, 0.63], 1, FJORD)
    expect(out[2]).toBeGreaterThan(out[0])
  })

  test('leaves a pixel with zero weight untouched', () => {
    expect(tintPixel([0.18, 0.09, 0.05], 0, FJORD)).toEqual([0.18, 0.09, 0.05])
  })

  test('keeps fabric detail: a darker input stays darker after tinting', () => {
    const light = tintPixel([0.6, 0.57, 0.54], 1, FJORD)
    const dark = tintPixel([0.4, 0.38, 0.36], 1, FJORD)
    expect(dark[2]).toBeLessThan(light[2])
  })
})
