import { describe, expect, it } from 'vitest'
import type { Box, MarkId, Timeline } from '../../shared/timeline.ts'
import { buildCuts } from './cuts.ts'
import {
  calloutsFor,
  captionsFor,
  currentZoom,
  MIN_CAPTION_FRAMES,
  placeLabel,
  ZOOM_EASE_FRAMES,
  zoomedBox,
  zoomsFor,
  zoomTransform,
} from './overlays.ts'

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

  it('points at the viewer, then the tray while the network is down, then the request log rows', () => {
    expect(callouts).toEqual([
      expect.objectContaining({ text: '1600px loaded for this angle only', box: VIEWER }),
      expect.objectContaining({ text: 'Network cut from Demo controls', box: TRAY }),
      expect.objectContaining({ text: '206 Partial Content: resumed, not restarted', box: LOG_ROWS, to: 625 }),
    ])
  })

  it('shows the dropped-network callout from the drop until the download resumes', () => {
    const cuts = buildCuts(take())
    const tray = callouts[1]
    expect(tray.from).toBe(captionsFor(take(), cuts)[2].to)
    expect(tray.to).toBe(captionsFor(take(), cuts)[3].from)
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

describe('currentZoom', () => {
  const frame = { width: 1920, height: 1080 }
  const zoom = { box: { x: 860, y: 490, width: 200, height: 100 }, scale: 1.3, from: 100, to: 200 }
  const full = zoomTransform(zoom.box, zoom.scale, frame)

  it('leaves the take alone outside every zoom', () => {
    expect(currentZoom([zoom], 50, frame)).toEqual({ scale: 1, translateX: 0, translateY: 0 })
    expect(currentZoom([zoom], 250, frame)).toEqual({ scale: 1, translateX: 0, translateY: 0 })
  })

  it('holds the full zoom between the ease in and the ease out', () => {
    expect(currentZoom([zoom], 150, frame)).toEqual(full)
  })

  it('is halfway in, halfway through the ease', () => {
    const half = currentZoom([zoom], 100 + ZOOM_EASE_FRAMES / 2, frame)
    expect(half.scale).toBeCloseTo(1.15)
    expect(half.translateX).toBeCloseTo(full.translateX / 2)
  })

  it('eases back out before the zoom ends', () => {
    expect(currentZoom([zoom], 200 - ZOOM_EASE_FRAMES / 2, frame).scale).toBeCloseTo(1.15)
  })
})

describe('placeLabel', () => {
  const frame = { width: 1920, height: 1080 }
  const label = { width: 460, height: 52 }

  it('puts the label beside a box on the left, centred on it', () => {
    const box = { x: 55, y: 591, width: 495, height: 86 }
    expect(placeLabel(box, label, frame)).toEqual({ x: 55 + 495 + 16, y: 591 + 43 - 26 })
  })

  it('goes left of a box with no room on its right', () => {
    const box = { x: 1544, y: 900, width: 352, height: 150 }
    expect(placeLabel(box, label, frame).x).toBe(1544 - 16 - 460)
  })

  it('goes below a box as wide as the frame', () => {
    const box = { x: 20, y: 100, width: 1880, height: 500 }
    expect(placeLabel(box, label, frame)).toEqual({ x: 20, y: 616 })
  })

  it('always stays inside the frame', () => {
    const box = { x: 1500, y: 1040, width: 400, height: 30 }
    const { x, y } = placeLabel(box, label, frame)
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x + label.width).toBeLessThanOrEqual(1920)
    expect(y + label.height).toBeLessThanOrEqual(1080)
  })
})

describe('zoomedBox', () => {
  it('moves and scales a box with the take', () => {
    expect(zoomedBox({ x: 100, y: 50, width: 200, height: 40 }, { scale: 1.5, translateX: -30, translateY: -10 })).toEqual({
      x: 120,
      y: 65,
      width: 300,
      height: 60,
    })
  })
})
