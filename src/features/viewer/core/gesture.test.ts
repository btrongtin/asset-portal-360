import { describe, expect, test } from 'vitest'
import { createGestureTracker } from './gesture'

describe('createGestureTracker', () => {
  test('one pointer at 1x rotates', () => {
    const gesture = createGestureTracker()
    gesture.down(1, 0, 0)

    expect(gesture.move(1, 30, 5, false)).toEqual({ type: 'rotate', dx: 30 })
    expect(gesture.move(1, 40, 5, false)).toEqual({ type: 'rotate', dx: 10 })
  })

  test('one pointer while zoomed pans', () => {
    const gesture = createGestureTracker()
    gesture.down(1, 10, 10)

    expect(gesture.move(1, 25, -5, true)).toEqual({ type: 'pan', dx: 15, dy: -15 })
  })

  test('two pointers pinch with factor from distance ratio', () => {
    const gesture = createGestureTracker()
    gesture.down(1, 100, 100)
    gesture.down(2, 200, 100)

    expect(gesture.pointerCount).toBe(2)
    expect(gesture.move(2, 300, 100, false)).toEqual({ type: 'pinch', factor: 2, focal: { x: 200, y: 100 } })
    expect(gesture.move(1, 200, 100, true)).toEqual({ type: 'pinch', factor: 0.5, focal: { x: 250, y: 100 } })
  })

  test('lifting one finger after a pinch does not jump', () => {
    const gesture = createGestureTracker()
    gesture.down(1, 100, 100)
    gesture.down(2, 200, 100)
    gesture.move(2, 300, 100, false)

    gesture.up(2)

    expect(gesture.pointerCount).toBe(1)
    expect(gesture.move(1, 160, 120, true)).toEqual({ type: 'pan', dx: 0, dy: 0 })
    expect(gesture.move(1, 170, 120, true)).toEqual({ type: 'pan', dx: 10, dy: 0 })
  })

  test('ignores moves from unknown pointers', () => {
    const gesture = createGestureTracker()
    gesture.down(1, 0, 0)

    expect(gesture.move(7, 30, 0, false)).toEqual({ type: 'none' })
  })

  test('a third finger does not disturb the pinch', () => {
    const gesture = createGestureTracker()
    gesture.down(1, 100, 100)
    gesture.down(2, 200, 100)
    gesture.down(3, 500, 500)

    expect(gesture.move(3, 600, 600, false)).toEqual({ type: 'none' })
    expect(gesture.move(2, 300, 100, false)).toMatchObject({ type: 'pinch', factor: 2 })
  })

  test('forgets lifted pointers', () => {
    const gesture = createGestureTracker()
    gesture.down(1, 0, 0)
    gesture.up(1)

    expect(gesture.pointerCount).toBe(0)
    expect(gesture.move(1, 30, 0, false)).toEqual({ type: 'none' })
  })
})
