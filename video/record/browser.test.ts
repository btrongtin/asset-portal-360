import { describe, expect, it } from 'vitest'
import { clipBox, pollUntil, unionBox } from './browser.ts'

describe('unionBox', () => {
  it('covers every box', () => {
    const rows = [
      { x: 30, y: 700, width: 380, height: 28 },
      { x: 30, y: 728, width: 400, height: 28 },
    ]
    expect(unionBox(rows)).toEqual({ x: 30, y: 700, width: 400, height: 56 })
  })

  it('is the box itself for one box', () => {
    const box = { x: 1, y: 2, width: 3, height: 4 }
    expect(unionBox([box])).toEqual(box)
  })
})

describe('clipBox', () => {
  const bounds = { x: 24, y: 600, width: 416, height: 256 }

  it('cuts off what a scrolling container hides', () => {
    expect(clipBox({ x: 42, y: 704, width: 588, height: 66 }, bounds)).toEqual({ x: 42, y: 704, width: 398, height: 66 })
  })

  it('leaves a box inside the bounds alone', () => {
    const box = { x: 50, y: 650, width: 100, height: 20 }
    expect(clipBox(box, bounds)).toEqual(box)
  })
})

describe('pollUntil', () => {
  it('returns the first value that passes', async () => {
    let n = 0
    const read = async () => ++n
    await expect(pollUntil(read, (value) => value >= 3, { what: 'n reaching 3', everyMs: 1 })).resolves.toBe(3)
  })

  it('fails naming what it waited for once the time is up', async () => {
    const read = async () => 0
    await expect(pollUntil(read, (value) => value > 0, { what: 'the download passing 63%', timeoutMs: 30, everyMs: 5 })).rejects.toThrow(
      /the download passing 63%/,
    )
  })
})
