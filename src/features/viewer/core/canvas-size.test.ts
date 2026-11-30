import { describe, expect, test } from 'vitest'
import { canvasPixelSize, fitContain } from './canvas-size'

describe('canvasPixelSize', () => {
  test('caps the device pixel ratio at 2', () => {
    expect(canvasPixelSize(390, 244, 3)).toEqual({ width: 780, height: 488 })
  })

  test('uses the CSS size as-is at DPR 1', () => {
    expect(canvasPixelSize(960, 600, 1)).toEqual({ width: 960, height: 600 })
  })

  test('rounds fractional sizes to whole pixels', () => {
    expect(canvasPixelSize(333.3, 208.4, 1.5)).toEqual({ width: 500, height: 313 })
  })
})

describe('fitContain', () => {
  test('letterboxes a wide image in a square box', () => {
    expect(fitContain(1600, 1000, 800, 800)).toEqual({ x: 0, y: 150, width: 800, height: 500 })
  })

  test('pillarboxes an image in a box that is wider than the image', () => {
    expect(fitContain(1600, 1000, 1000, 500)).toEqual({ x: 100, y: 0, width: 800, height: 500 })
  })

  test('fills a box with the same aspect ratio exactly', () => {
    expect(fitContain(800, 500, 1600, 1000)).toEqual({ x: 0, y: 0, width: 1600, height: 1000 })
  })
})
