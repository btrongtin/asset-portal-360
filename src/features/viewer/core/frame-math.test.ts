import { describe, expect, test } from 'vitest'
import { dragToFrameOffset, frameToAngle, nearestLoaded } from './frame-math'

describe('frameToAngle', () => {
  test('maps a frame to its angle in degrees', () => {
    expect(frameToAngle(9, 72)).toBe(45)
    expect(frameToAngle(0, 72)).toBe(0)
    expect(frameToAngle(3, 36)).toBe(30)
  })
})

describe('dragToFrameOffset', () => {
  test('dragging the full viewer width turns one full revolution', () => {
    expect(dragToFrameOffset(800, 800, 72)).toBe(72)
    expect(dragToFrameOffset(400, 800, 72)).toBe(36)
  })

  test('rounds small drags to zero without a negative zero', () => {
    expect(dragToFrameOffset(-5, 800, 72)).toBe(0)
  })

  test('dragging left gives a negative offset', () => {
    expect(dragToFrameOffset(-200, 800, 72)).toBe(-18)
  })
})

describe('nearestLoaded', () => {
  test('returns the closest loaded frame', () => {
    expect(nearestLoaded(10, 72, (i) => i === 8 || i === 13)).toBe(8)
  })

  test('returns the target itself when it is loaded', () => {
    expect(nearestLoaded(10, 72, (i) => i === 10 || i === 11)).toBe(10)
  })

  test('searches across the wrap-around', () => {
    expect(nearestLoaded(1, 72, (i) => i === 70)).toBe(70)
    expect(nearestLoaded(70, 72, (i) => i === 1)).toBe(1)
  })

  test('returns null when nothing is loaded', () => {
    expect(nearestLoaded(5, 72, () => false)).toBeNull()
  })
})
