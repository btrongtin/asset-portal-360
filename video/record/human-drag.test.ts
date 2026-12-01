import { describe, expect, it } from 'vitest'
import { dragPath } from './human-drag.ts'

describe('dragPath', () => {
  const path = dragPath({ x: 0, y: 10 }, { x: 300, y: 10 }, 1000)

  it('starts at the start point and ends at the end point on time', () => {
    expect(path[0]).toEqual({ x: 0, y: 10, atMs: 0 })
    expect(path.at(-1)).toEqual({ x: 300, y: 10, atMs: 1000 })
  })

  it('moves every 16 ms', () => {
    expect(path).toHaveLength(Math.ceil(1000 / 16) + 1)
  })

  it('never moves backwards', () => {
    for (let i = 1; i < path.length; i++) expect(path[i].x).toBeGreaterThanOrEqual(path[i - 1].x)
  })

  it('is halfway at half time', () => {
    const middle = path.reduce((best, point) => (Math.abs(point.atMs - 500) < Math.abs(best.atMs - 500) ? point : best))
    expect(Math.abs(middle.x - 150)).toBeLessThanOrEqual(5)
  })

  it('eases in: the first step is shorter than a step in the middle', () => {
    const half = Math.floor(path.length / 2)
    expect(path[1].x - path[0].x).toBeLessThan(path[half + 1].x - path[half].x)
  })
})
