import { describe, expect, it } from 'vitest'
import { createTimeline, markAt, parseTimeline, type Timeline } from './timeline.ts'

/** A clock that returns the given times in order. */
function clock(...times: number[]): () => number {
  let i = 0
  return () => times[Math.min(i++, times.length - 1)]
}

describe('createTimeline', () => {
  it('records marks in ms since the timeline was created', () => {
    const timeline = createTimeline(clock(1000, 1250, 1900))
    timeline.mark('hook-start')
    timeline.mark('drop', { value: 63 })

    expect(timeline.toJSON().marks).toEqual([
      { id: 'hook-start', ms: 250 },
      { id: 'drop', ms: 900, value: 63 },
    ])
  })

  it('keeps the box of the element a mark points at', () => {
    const timeline = createTimeline(clock(0, 40))
    const box = { x: 360, y: 98, width: 840, height: 525 }
    timeline.mark('drag-start', { box })

    expect(timeline.toJSON().marks[0]).toEqual({ id: 'drag-start', ms: 40, box })
  })

  it('describes the 1080p, 25 fps take', () => {
    const { width, height, fps } = createTimeline(clock(0)).toJSON()
    expect({ width, height, fps }).toEqual({ width: 1920, height: 1080, fps: 25 })
  })

  it('refuses the same mark twice', () => {
    const timeline = createTimeline(clock(0, 10, 20))
    timeline.mark('lost')
    expect(() => timeline.mark('lost')).toThrow(/lost/)
  })
})

describe('markAt', () => {
  const timeline: Timeline = { width: 1920, height: 1080, fps: 25, marks: [{ id: 'drop', ms: 900, value: 63 }] }

  it('finds a mark by id', () => {
    expect(markAt(timeline, 'drop')).toEqual({ id: 'drop', ms: 900, value: 63 })
  })

  it('names the missing mark', () => {
    expect(() => markAt(timeline, 'lost')).toThrow(/lost/)
  })
})

describe('parseTimeline', () => {
  const valid = {
    width: 1920,
    height: 1080,
    fps: 25,
    marks: [{ id: 'log-shown', ms: 20_000, box: { x: 24, y: 700, width: 416, height: 60 } }],
  }

  it('accepts a recorded timeline unchanged', () => {
    expect(parseTimeline(valid)).toEqual(valid)
  })

  it('rejects an unknown mark id', () => {
    expect(() => parseTimeline({ ...valid, marks: [{ id: 'nope', ms: 1 }] })).toThrow(/nope/)
  })

  it('rejects a negative time', () => {
    expect(() => parseTimeline({ ...valid, marks: [{ id: 'end', ms: -5 }] })).toThrow(/end/)
  })

  it('rejects a take that is not 1080p at 25 fps', () => {
    expect(() => parseTimeline({ ...valid, fps: 30 })).toThrow(/fps/)
  })
})
