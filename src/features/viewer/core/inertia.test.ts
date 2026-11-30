import { describe, expect, test } from 'vitest'
import { createVelocityTracker, stepInertia } from './inertia'

describe('createVelocityTracker', () => {
  test('velocity uses only the last 100 ms', () => {
    const tracker = createVelocityTracker()
    tracker.add(0, 0)
    tracker.add(100, 900)
    tracker.add(130, 1000)

    expect(tracker.velocity()).toBeCloseTo(0.3)
  })

  test('a pointer held still before release has no velocity', () => {
    const tracker = createVelocityTracker()
    tracker.add(0, 0)
    tracker.add(200, 50)
    tracker.add(200, 400)

    expect(tracker.velocity()).toBe(0)
  })

  test('reports leftward movement as negative velocity', () => {
    const tracker = createVelocityTracker()
    tracker.add(100, 0)
    tracker.add(50, 50)

    expect(tracker.velocity()).toBeCloseTo(-1)
  })
})

describe('stepInertia', () => {
  test('inertia decays to a stop', () => {
    let velocity = 1
    let total = 0
    let steps = 0
    let done = false
    while (!done && steps < 1000) {
      const step = stepInertia(velocity, 16)
      velocity = step.velocity
      total += step.deltaX
      done = step.done
      steps++
    }

    expect(done).toBe(true)
    expect(steps).toBeLessThan(200)
    expect(Number.isFinite(total)).toBe(true)
    expect(total).toBeGreaterThan(0)
  })

  test('applies 0.95 friction per 16 ms whatever the frame time', () => {
    expect(stepInertia(1, 16).velocity).toBeCloseTo(0.95)
    expect(stepInertia(1, 32).velocity).toBeCloseTo(0.95 * 0.95)
  })

  test('stops below 0.02 px/ms', () => {
    expect(stepInertia(0.021, 16).done).toBe(true)
    expect(stepInertia(0.5, 16).done).toBe(false)
  })
})
