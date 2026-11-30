import { describe, expect, test } from 'vitest'
import { clampTransform, IDENTITY, MAX_ZOOM, panBy, sameTransform, sourceRect, zoomAt } from './zoom'

describe('sourceRect', () => {
  test('shows the whole image at 1x', () => {
    expect(sourceRect(IDENTITY, 1600, 1000)).toEqual({ x: 0, y: 0, width: 1600, height: 1000 })
  })

  test('shows the part of the image around the centre when zoomed', () => {
    expect(sourceRect({ scale: 2, centerX: 0.75, centerY: 0.25 }, 1600, 1000)).toEqual({
      x: 800,
      y: 0,
      width: 800,
      height: 500,
    })
  })
})

describe('zoomAt', () => {
  test('zooms around the middle', () => {
    expect(zoomAt(IDENTITY, 2, { x: 0.5, y: 0.5 })).toEqual({ scale: 2, centerX: 0.5, centerY: 0.5 })
  })

  test('keeps the point under the focal position in place', () => {
    const z = zoomAt(IDENTITY, 2, { x: 1, y: 1 })
    expect(z.centerX).toBe(0.75)
    expect(z.centerY).toBe(0.75)
  })

  test('keeps an inner focal point fixed on screen', () => {
    const before = { scale: 2, centerX: 0.5, centerY: 0.5 }
    const focal = { x: 0.25, y: 0.75 }
    const after = zoomAt(before, 1.5, focal)
    const imagePoint = (t: typeof before, f: number, c: number) => c + (f - 0.5) / t.scale
    expect(imagePoint(after, focal.x, after.centerX)).toBeCloseTo(imagePoint(before, focal.x, before.centerX))
    expect(imagePoint(after, focal.y, after.centerY)).toBeCloseTo(imagePoint(before, focal.y, before.centerY))
  })

  test(`never zooms past ${MAX_ZOOM}x`, () => {
    expect(zoomAt(IDENTITY, 10, { x: 0.5, y: 0.5 }).scale).toBe(4)
  })

  test('zooming out below 1x returns to the whole image', () => {
    expect(zoomAt({ scale: 2, centerX: 0.7, centerY: 0.5 }, 0.25, { x: 0.5, y: 0.5 })).toEqual(IDENTITY)
  })
})

describe('panBy', () => {
  test('moves the image with the pointer', () => {
    expect(panBy({ scale: 2, centerX: 0.5, centerY: 0.5 }, -0.1, 0.1)).toEqual({ scale: 2, centerX: 0.55, centerY: 0.45 })
  })

  test('stops at the edge of the image', () => {
    expect(panBy({ scale: 2, centerX: 0.5, centerY: 0.5 }, -10, 0).centerX).toBe(0.75)
  })

  test('does nothing at 1x', () => {
    expect(panBy(IDENTITY, 0.3, -0.2)).toEqual(IDENTITY)
  })
})

describe('clampTransform', () => {
  test('pulls the centre back inside the image for the current scale', () => {
    expect(clampTransform({ scale: 4, centerX: 0, centerY: 1 })).toEqual({ scale: 4, centerX: 0.125, centerY: 0.875 })
  })

  test('clamps the scale to 1..MAX_ZOOM', () => {
    expect(clampTransform({ scale: 0.5, centerX: 0.2, centerY: 0.5 })).toEqual(IDENTITY)
    expect(clampTransform({ scale: 9, centerX: 0.5, centerY: 0.5 }).scale).toBe(MAX_ZOOM)
  })
})

describe('sameTransform', () => {
  test('compares scale and centre', () => {
    expect(sameTransform(IDENTITY, { scale: 1, centerX: 0.5, centerY: 0.5 })).toBe(true)
    expect(sameTransform(IDENTITY, { scale: 1.5, centerX: 0.5, centerY: 0.5 })).toBe(false)
    expect(sameTransform({ scale: 2, centerX: 0.3, centerY: 0.5 }, { scale: 2, centerX: 0.3, centerY: 0.6 })).toBe(false)
  })
})
