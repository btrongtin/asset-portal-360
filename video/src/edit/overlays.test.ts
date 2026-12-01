import { describe, expect, it } from 'vitest'
import type { Box, MarkId, Timeline } from '../../shared/timeline.ts'
import { buildCuts } from './cuts.ts'
import { calloutsFor, captionsFor, MIN_CAPTION_FRAMES, zoomsFor, zoomTransform } from './overlays.ts'

const VIEWER: Box = { x: 361, y: 98, width: 838, height: 523 }
const TRAY: Box = { x: 1544, y: 902, width: 352, height: 154 }
const LOG_ROWS: Box = { x: 42, y: 704.5, width: 381, height: 66 }

/** Times from a real take, with the tray stopping at 67% after the script clicked at 63%. */
function take(overrides: Partial<Record<MarkId, number>> = {}): Timeline {
  const ms: Record<MarkId, number> = {
    'hook-start': 668,
    'hook-end': 3188,
    'drag-start': 3627,
    'zoom-sharp': 5743,
    'colour-done': 9790,
    'dialog-open': 9842,
    ready: 13871,
    'download-start': 13958,
    drop: 18830,
    lost: 18891,
    restore: 20433,
    resumed: 20584,
    done: 22942,
    'log-shown': 23707,
    end: 26216,
    ...overrides,
  }
  const extra: Partial<Record<MarkId, { box?: Box; value?: number }>> = {
    'zoom-sharp': { box: VIEWER },
    drop: { value: 63 },
    lost: { value: 67, box: TRAY },
    'log-shown': { box: LOG_ROWS },
  }
  const marks = (Object.keys(ms) as MarkId[]).map((id) => ({ id, ms: ms[id], ...extra[id] }))
  return { width: 1920, height: 1080, fps: 25, marks }
}

const overlaysOf = (timeline: Timeline) => {
  const cuts = buildCuts(timeline)
  return { captions: captionsFor(timeline, cuts), callouts: calloutsFor(timeline, cuts), zooms: zoomsFor(timeline, cuts) }
}

describe('captionsFor', () => {
  const { captions } = overlaysOf(take())

  it('quotes the percent the tray showed when the connection dropped, not where the script clicked', () => {
    const resume = captions.find((caption) => caption.text.startsWith('Resumes'))
    expect(resume?.text).toBe('Resumes from 67%, not from zero')
    expect(resume?.sub).toBe('Simulated drop · real recovery: HTTP Range request → 206 Partial Content')
  })

  it('says what each scene shows, in order', () => {
    expect(captions.map((caption) => caption.text)).toEqual([
      'Canvas 360° viewer: drag, zoom, switch colours',
      'Exports run in the background',
      'Progress from real bytes',
      'Resumes from 67%, not from zero',
    ])
  })

  it('keeps every caption on screen long enough to read, inside the video, one at a time', () => {
    for (const caption of captions) {
      expect(caption.to - caption.from).toBeGreaterThanOrEqual(MIN_CAPTION_FRAMES)
      expect(caption.from).toBeGreaterThanOrEqual(0)
      expect(caption.to).toBeLessThanOrEqual(750)
    }
    for (let i = 1; i < captions.length; i++) expect(captions[i].from).toBeGreaterThanOrEqual(captions[i - 1].to)
  })

  it('refuses a take where the download resumes too close to the end to read the caption', () => {
    const late = take({ resumed: 26_150 })
    expect(() => captionsFor(late, buildCuts(late))).toThrow(/resumed/)
  })
})

describe('calloutsFor', () => {
  const { callouts } = overlaysOf(take())

  it('points at the viewer when the sharper frames arrive, and at the request log rows at the end', () => {
    expect(callouts).toEqual([
      expect.objectContaining({ text: '1600px loaded for this angle only', box: VIEWER }),
      expect.objectContaining({ text: '206 Partial Content: resumed, not restarted', box: LOG_ROWS, to: 625 }),
    ])
  })
})

describe('zoomsFor', () => {
  const { zooms } = overlaysOf(take())

  it('zooms gently on the viewer and on the request log', () => {
    expect(zooms.map((zoom) => [zoom.box, zoom.scale])).toEqual([
      [VIEWER, 1.2],
      [LOG_ROWS, 1.3],
    ])
  })

  it('never zooms past 1.3x, since the take is only 1080p', () => {
    for (const zoom of zooms) expect(zoom.scale).toBeLessThanOrEqual(1.3)
  })
})

describe('zoomTransform', () => {
  const frame = { width: 1920, height: 1080 }

  it('centres a box in the middle of the frame', () => {
    const { scale, translateX, translateY } = zoomTransform({ x: 860, y: 490, width: 200, height: 100 }, 1.3, frame)
    expect(scale).toBe(1.3)
    expect(translateX + 960 * scale).toBeCloseTo(960)
    expect(translateY + 540 * scale).toBeCloseTo(540)
  })

  it('stops at the edge instead of showing what lies outside the video', () => {
    const { translateX, translateY } = zoomTransform({ x: 1800, y: 1000, width: 100, height: 60 }, 1.3, frame)
    expect(translateX).toBeCloseTo(-(1.3 - 1) * 1920)
    expect(translateY).toBeCloseTo(-(1.3 - 1) * 1080)
  })

  it('stops at the top-left edge too', () => {
    const { translateX, translateY } = zoomTransform({ x: 0, y: 0, width: 40, height: 40 }, 1.3, frame)
    expect(translateX).toBe(0)
    expect(translateY).toBe(0)
  })
})
