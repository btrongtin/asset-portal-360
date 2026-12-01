// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi, type Mock } from 'vitest'
import type { FetchBitmap } from './frame-store'
import { createViewerController, type ViewerController, type ViewerState } from './viewer-controller'

const LOW = Array.from({ length: 72 }, (_, i) => `/f/800/frame-${i}.webp`)
const HIGH = Array.from({ length: 72 }, (_, i) => `/f/1600/frame-${i}.webp`)

let rafCallbacks = new Map<number, FrameRequestCallback>()
let nextRafId = 1
let controller: ViewerController | null = null
let context: { clearRect: Mock; drawImage: Mock }
let resizeObservers: Array<{ callback: ResizeObserverCallback; disconnect: Mock }> = []

function flushFrames(): void {
  const callbacks = [...rafCallbacks.values()]
  rafCallbacks = new Map()
  for (const callback of callbacks) callback(performance.now())
}

function fakeBitmap(width = 800, height = 500): ImageBitmap {
  return { width, height, close: vi.fn() } as unknown as ImageBitmap
}

interface PendingFetch {
  url: string
  signal: AbortSignal
  resolve: (bitmap: ImageBitmap) => void
}

/** Every fetch stays pending until the test resolves it. */
function controllableFetch() {
  const pending: PendingFetch[] = []
  const fetchBitmap: FetchBitmap = (url, signal) =>
    new Promise<ImageBitmap>((resolve) => pending.push({ url, signal, resolve }))
  const find = (url: string) => pending.find((request) => request.url === url)
  return {
    fetchBitmap,
    urls: () => pending.map((request) => request.url),
    find,
    resolve(url: string, bitmap: ImageBitmap) {
      const request = find(url)
      if (!request) throw new Error(`no request for ${url}`)
      request.resolve(bitmap)
    },
  }
}

/** Resolves only the frames in `ready`; the rest stay in flight. */
function fetchOnly(ready: number[]): FetchBitmap {
  return (url) => (ready.some((i) => url === LOW[i]) ? Promise.resolve(fakeBitmap()) : new Promise(() => {}))
}

function createCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  document.body.append(canvas)
  return canvas
}

function press(canvas: HTMLCanvasElement, key: string): void {
  canvas.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
}

/** Mocked clock read by the controller through performance.now(). */
let now = 0

function pointer(canvas: HTMLCanvasElement, type: string, clientX: number, init: PointerEventInit = {}): void {
  canvas.dispatchEvent(
    new PointerEvent(type, { pointerId: 1, isPrimary: true, button: 0, clientX, bubbles: true, cancelable: true, ...init }),
  )
}

/** A 720 × 450 CSS px canvas: 10 px of drag is one frame. */
function createWideCanvas(): HTMLCanvasElement {
  const canvas = createCanvas()
  Object.defineProperty(canvas, 'clientWidth', { value: 720 })
  Object.defineProperty(canvas, 'clientHeight', { value: 450 })
  return canvas
}

/** A canvas whose backing store is `width` × 5/8 `width` device px. */
function canvasOfWidth(width: number): HTMLCanvasElement {
  const canvas = createWideCanvas()
  canvas.width = width
  canvas.height = (width * 5) / 8
  return canvas
}

function wheel(canvas: HTMLCanvasElement, deltaY: number, clientX = 360, clientY = 225): WheelEvent {
  const event = new WheelEvent('wheel', { deltaY, clientX, clientY, bubbles: true, cancelable: true })
  canvas.dispatchEvent(event)
  return event
}

/** The source rect (sx, sy, sw, sh) of the last drawImage call. */
function lastSourceRect(): number[] {
  return context.drawImage.mock.calls.at(-1)?.slice(1, 5) ?? []
}

function useFakeTimeouts(): void {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
}

/** Drags right 80 px in 32 ms (2.5 px/ms) and releases: frame 64, 320°. */
function flick(canvas: HTMLCanvasElement): void {
  now = 0
  pointer(canvas, 'pointerdown', 100)
  now = 16
  pointer(canvas, 'pointermove', 140)
  now = 32
  pointer(canvas, 'pointermove', 180)
  pointer(canvas, 'pointerup', 180)
}

/** Runs `count` animation frames 16 ms apart. */
function advanceFrames(count: number): void {
  for (let i = 0; i < count; i++) {
    now += 16
    flushFrames()
  }
}

beforeEach(() => {
  now = 0
  vi.spyOn(performance, 'now').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    const id = nextRafId++
    rafCallbacks.set(id, callback)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn((id: number) => rafCallbacks.delete(id)))
  resizeObservers = []
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn()
      disconnect = vi.fn()
      constructor(callback: ResizeObserverCallback) {
        resizeObservers.push({ callback, disconnect: this.disconnect })
      }
    },
  )
  context = { clearRect: vi.fn(), drawImage: vi.fn() }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
})

afterEach(() => {
  vi.useRealTimers()
  controller?.dispose()
  controller = null
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  rafCallbacks = new Map()
})

describe('createViewerController', () => {
  test('exposes the canvas as an accessible slider', () => {
    const canvas = createCanvas()
    controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate Wrenmoor Sofa', fetchBitmap: fetchOnly([]) })

    expect(canvas.getAttribute('role')).toBe('slider')
    expect(canvas.tabIndex).toBe(0)
    expect(canvas.getAttribute('aria-label')).toBe('Rotate Wrenmoor Sofa')
    expect(canvas.getAttribute('aria-valuemin')).toBe('0')
    expect(canvas.getAttribute('aria-valuemax')).toBe('355')
    expect(canvas.getAttribute('aria-valuenow')).toBe('0')
    expect(canvas.getAttribute('aria-valuetext')).toBe('0°')
    expect(canvas.style.touchAction).toBe('pan-y')
  })

  test('dispose removes every listener it added and cancels rAF', () => {
    const canvas = createCanvas()
    const added = vi.spyOn(canvas, 'addEventListener')
    const removed = vi.spyOn(canvas, 'removeEventListener')
    controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
    controller.dispose()
    controller = null

    const pairs = (calls: unknown[][]) => calls.map(([type, listener]) => [type, listener])
    expect(added.mock.calls.length).toBeGreaterThan(0)
    expect(pairs(removed.mock.calls)).toEqual(expect.arrayContaining(pairs(added.mock.calls)))
    expect(removed.mock.calls).toHaveLength(added.mock.calls.length)
    expect(cancelAnimationFrame).toHaveBeenCalled()
    expect(resizeObservers[0].disconnect).toHaveBeenCalled()
  })

  test('ArrowRight advances 5 degrees and updates aria-valuenow', () => {
    const canvas = createCanvas()
    controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })

    press(canvas, 'ArrowRight')

    expect(canvas.getAttribute('aria-valuenow')).toBe('5')
    expect(canvas.getAttribute('aria-valuetext')).toBe('5°')
  })

  test('ArrowLeft wraps from 0 to 355', () => {
    const canvas = createCanvas()
    controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })

    press(canvas, 'ArrowLeft')

    expect(canvas.getAttribute('aria-valuenow')).toBe('355')
  })

  test('draws the nearest loaded frame while the target is missing', async () => {
    const canvas = createCanvas()
    controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([0, 8]) })
    await vi.waitFor(() => {
      flushFrames()
      expect(canvas.dataset.drawnSrc).toBe(LOW[0])
    })

    controller.rotateBy(10)
    flushFrames()

    expect(canvas.dataset.drawnSrc).toBe(LOW[8])
  })

  test('reports loading progress and the current angle through onState', async () => {
    const canvas = createCanvas()
    const states: ViewerState[] = []
    controller = createViewerController({
      canvas,
      frames: { low: LOW, high: HIGH },
      label: 'Rotate',
      fetchBitmap: fetchOnly([0, 8]),
      onState: (state) => states.push(state),
    })
    await vi.waitFor(() => expect(states.at(-1)?.loaded).toBe(2))

    controller.rotateBy(3)

    expect(states.at(-1)).toEqual({ frame: 3, angle: 15, scale: 1, loaded: 2, failed: 0, total: 72 })
  })

  describe('inertia', () => {
    test('keeps turning after a fast release, then stops', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      flick(canvas)
      expect(canvas.getAttribute('aria-valuenow')).toBe('320')

      advanceFrames(5)
      const afterFiveFrames = canvas.getAttribute('aria-valuenow')
      expect(afterFiveFrames).not.toBe('320')

      advanceFrames(300)
      const settled = canvas.getAttribute('aria-valuenow')
      advanceFrames(10)
      expect(canvas.getAttribute('aria-valuenow')).toBe(settled)
      expect(rafCallbacks.size).toBe(0)
    })

    test('reduced motion disables inertia', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({
        canvas,
        frames: { low: LOW, high: HIGH },
        label: 'Rotate',
        fetchBitmap: fetchOnly([]),
        reducedMotion: true,
      })
      flick(canvas)

      advanceFrames(20)

      expect(canvas.getAttribute('aria-valuenow')).toBe('320')
    })

    test('measures the flick speed from the moment of the press', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      flick(canvas) // 80 px in 32 ms

      advanceFrames(1)

      // 2.5 px/ms for 16 ms = 40 px = 4 more frames back: 320° → 300°.
      expect(canvas.getAttribute('aria-valuenow')).toBe('300')
    })

    test('never steps backwards when the first frame is timed before the release', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      flick(canvas) // 2.5 px/ms to the right: frames count down from 64
      // rAF passes the frame's start time, which can be earlier than the release event.
      now = 27
      flushFrames()

      expect(canvas.getAttribute('aria-valuenow')).toBe('320')
    })

    test('a long pause between frames (hidden tab) does not fling many turns at once', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      flick(canvas)

      now = 10_032
      flushFrames()

      // At most one ~64 ms step at 2.5 px/ms: 160 px, 16 frames.
      const turned = 320 - Number(canvas.getAttribute('aria-valuenow'))
      expect(turned).toBeGreaterThan(0)
      expect(turned).toBeLessThanOrEqual(16 * 5)
    })

    test('touching again stops the spin', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      flick(canvas)
      advanceFrames(2)

      pointer(canvas, 'pointerdown', 300)
      const caught = canvas.getAttribute('aria-valuenow')
      advanceFrames(20)

      expect(canvas.getAttribute('aria-valuenow')).toBe(caught)
    })

    test('a cancelled pointer does not spin', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      now = 0
      pointer(canvas, 'pointerdown', 100)
      now = 16
      pointer(canvas, 'pointermove', 140)
      pointer(canvas, 'pointercancel', 140)
      const released = canvas.getAttribute('aria-valuenow')

      advanceFrames(20)

      expect(canvas.getAttribute('aria-valuenow')).toBe(released)
    })
  })

  describe('keyboard', () => {
    test('ArrowUp and ArrowDown step like Right and Left', () => {
      const canvas = createCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })

      press(canvas, 'ArrowUp')
      expect(canvas.getAttribute('aria-valuenow')).toBe('5')
      press(canvas, 'ArrowDown')
      press(canvas, 'ArrowDown')
      expect(canvas.getAttribute('aria-valuenow')).toBe('355')
    })

    test('Home and End jump to the first and last angle', () => {
      const canvas = createCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })

      press(canvas, 'End')
      expect(canvas.getAttribute('aria-valuenow')).toBe('355')
      press(canvas, 'Home')
      expect(canvas.getAttribute('aria-valuenow')).toBe('0')
    })

    test('leaves modified keys such as Ctrl+= page zoom to the browser', () => {
      const canvas = createCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      const keys: KeyboardEventInit[] = [
        { key: '=', ctrlKey: true },
        { key: '-', metaKey: true },
        { key: 'ArrowLeft', altKey: true },
      ]

      const prevented = keys.map((init) => {
        const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true })
        canvas.dispatchEvent(event)
        return event.defaultPrevented
      })

      expect(prevented).toEqual([false, false, false])
      expect(canvas.dataset.scale).toBe('1')
      expect(canvas.getAttribute('aria-valuenow')).toBe('0')
    })

    test('+, = and - zoom by 1.5 around the centre', () => {
      const canvas = createCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })

      press(canvas, '+')
      expect(canvas.dataset.scale).toBe('1.5')
      press(canvas, '=')
      expect(canvas.dataset.scale).toBe('2.25')
      press(canvas, '-')
      press(canvas, '-')
      expect(canvas.dataset.scale).toBe('1')
    })
  })

  describe('pointer wiring', () => {
    test('moves inside one frame step neither notify nor redraw, so a drag never re-renders per pixel', () => {
      const canvas = createWideCanvas()
      const states: ViewerState[] = []
      controller = createViewerController({
        canvas,
        frames: { low: LOW, high: HIGH },
        label: 'Rotate',
        fetchBitmap: fetchOnly([]),
        onState: (state) => states.push(state),
      })
      flushFrames()
      states.length = 0
      const setAttribute = vi.spyOn(canvas, 'setAttribute')

      pointer(canvas, 'pointerdown', 100)
      for (const x of [101, 102, 103, 104]) pointer(canvas, 'pointermove', x)

      expect(states).toEqual([])
      expect(setAttribute).not.toHaveBeenCalled()
      expect(rafCallbacks.size).toBe(0)

      // A whole frame step (10 px on this canvas) is one change, drawn on the next animation frame.
      pointer(canvas, 'pointermove', 110)
      expect(states.map((state) => state.angle)).toEqual([355])
      expect(rafCallbacks.size).toBe(1)
    })

    test('ignores buttons other than the main one', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })

      pointer(canvas, 'pointerdown', 100, { button: 2 })
      pointer(canvas, 'pointermove', 200)

      expect(canvas.getAttribute('aria-valuenow')).toBe('0')
    })

    test('pointercancel ends the drag', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      pointer(canvas, 'pointerdown', 100)
      pointer(canvas, 'pointermove', 120)
      pointer(canvas, 'pointercancel', 120)

      pointer(canvas, 'pointermove', 300)

      expect(canvas.getAttribute('aria-valuenow')).toBe('350')
    })

    test('dragging still works when pointer capture throws', () => {
      const canvas = createWideCanvas()
      canvas.setPointerCapture = () => {
        throw new DOMException('gone', 'NotFoundError')
      }
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      const uncaught: ErrorEvent[] = []
      const onError = (event: ErrorEvent) => {
        event.preventDefault()
        uncaught.push(event)
      }
      window.addEventListener('error', onError)

      pointer(canvas, 'pointerdown', 100)
      pointer(canvas, 'pointermove', 130)
      window.removeEventListener('error', onError)

      expect(uncaught).toEqual([])
      expect(canvas.getAttribute('aria-valuenow')).toBe('345')
    })

    test('a second finger pinches instead of rotating', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      const touch = { pointerType: 'touch', clientY: 225 }
      pointer(canvas, 'pointerdown', 260, { ...touch, pointerId: 1 })
      pointer(canvas, 'pointerdown', 460, { ...touch, pointerId: 2, isPrimary: false })

      pointer(canvas, 'pointermove', 660, { ...touch, pointerId: 2, isPrimary: false })

      expect(canvas.dataset.scale).toBe('2')
      expect(canvas.getAttribute('aria-valuenow')).toBe('0')
    })

    test('dragging while zoomed pans instead of rotating', async () => {
      const canvas = canvasOfWidth(720)
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([0]) })
      await vi.waitFor(() => {
        flushFrames()
        expect(canvas.dataset.drawnSrc).toBe(LOW[0])
      })
      controller.zoomIn()
      controller.zoomIn()
      flushFrames()
      const [centredX] = lastSourceRect()

      pointer(canvas, 'pointerdown', 400)
      pointer(canvas, 'pointermove', 310)
      flushFrames()

      expect(canvas.getAttribute('aria-valuenow')).toBe('0')
      // 90 CSS px of a 720 px wide image at 2.25× moves the view 1/8 of the visible width.
      expect(lastSourceRect()[0]).toBeCloseTo(centredX + 800 / 2.25 / 8)
    })
  })

  describe('zoom', () => {
    test('touch-action switches to none while zoomed', () => {
      const canvas = createCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })

      controller.zoomIn()
      expect(canvas.dataset.scale).toBe('1.5')
      expect(canvas.style.touchAction).toBe('none')

      controller.zoomOut()
      expect(canvas.dataset.scale).toBe('1')
      expect(canvas.style.touchAction).toBe('pan-y')
    })

    test('draws only the zoomed part of the frame', async () => {
      const canvas = canvasOfWidth(800)
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([0]) })
      await vi.waitFor(() => {
        flushFrames()
        expect(canvas.dataset.drawnSrc).toBe(LOW[0])
      })

      controller.zoomIn()
      flushFrames()

      const [, sx, sy, sw, sh, dx, dy, dw, dh] = context.drawImage.mock.calls.at(-1) ?? []
      expect([sx, sy, sw, sh].map((v: number) => Math.round(v))).toEqual([133, 83, 533, 333])
      expect([dx, dy, dw, dh]).toEqual([0, 0, 800, 500])
    })

    test('wheel zooms around the pointer and keeps the page from scrolling', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })

      const event = wheel(canvas, -500)

      expect(event.defaultPrevented).toBe(true)
      expect(Number(canvas.dataset.scale)).toBeCloseTo(Math.E)
    })

    test('wheel down at 1x has nothing to zoom out, so the page scrolls', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })

      expect(wheel(canvas, 300).defaultPrevented).toBe(false)
      expect(canvas.dataset.scale).toBe('1')
    })

    test('wheel up at the maximum zoom lets the page scroll', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      wheel(canvas, -2000)
      expect(canvas.dataset.scale).toBe('4')

      expect(wheel(canvas, -100).defaultPrevented).toBe(false)
    })

    test('wheel that zooms out part of the way still keeps the page still', () => {
      const canvas = createWideCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      controller.zoomIn()

      expect(wheel(canvas, 2000).defaultPrevented).toBe(true)
      expect(canvas.dataset.scale).toBe('1')
    })

    test('reports the scale through onState', () => {
      const canvas = createCanvas()
      const states: ViewerState[] = []
      controller = createViewerController({
        canvas,
        frames: { low: LOW, high: HIGH },
        label: 'Rotate',
        fetchBitmap: fetchOnly([]),
        onState: (state) => states.push(state),
      })

      controller.zoomIn()

      expect(states.at(-1)?.scale).toBe(1.5)
    })
  })

  describe('hi-res frames', () => {
    test('loads the 1600px frame after 200 ms idle on a wide canvas', async () => {
      useFakeTimeouts()
      const net = controllableFetch()
      controller = createViewerController({ canvas: canvasOfWidth(1920), frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      controller.rotateBy(3)

      await vi.advanceTimersByTimeAsync(199)
      expect(net.urls()).not.toContain(HIGH[3])
      await vi.advanceTimersByTimeAsync(1)
      expect(net.urls()).toContain(HIGH[3])
    })

    test('does not load hi-res on a narrow canvas at 1x', async () => {
      useFakeTimeouts()
      const net = controllableFetch()
      controller = createViewerController({ canvas: canvasOfWidth(780), frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: net.fetchBitmap })

      await vi.advanceTimersByTimeAsync(1000)

      expect(net.urls().filter((url) => url.includes('/1600/'))).toEqual([])
    })

    test('zooming loads the hi-res frame at once, even on a narrow canvas', () => {
      const net = controllableFetch()
      controller = createViewerController({ canvas: canvasOfWidth(780), frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: net.fetchBitmap })

      controller.zoomIn()

      expect(net.urls()).toContain(HIGH[0])
    })

    test('aborts the hi-res request when the frame changes', async () => {
      useFakeTimeouts()
      const net = controllableFetch()
      controller = createViewerController({ canvas: canvasOfWidth(1920), frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      await vi.advanceTimersByTimeAsync(200)
      const request = net.find(HIGH[0])
      expect(request?.signal.aborted).toBe(false)

      controller.rotateBy(1)

      expect(request?.signal.aborted).toBe(true)
    })

    test('draws the 1600px bitmap of the current frame once it arrives', async () => {
      useFakeTimeouts()
      const net = controllableFetch()
      const canvas = canvasOfWidth(1920)
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      await vi.advanceTimersByTimeAsync(200)

      net.resolve(HIGH[0], fakeBitmap(1600, 1000))
      await vi.advanceTimersByTimeAsync(0)
      flushFrames()

      expect(canvas.dataset.drawnSrc).toBe(HIGH[0])
    })

    test('evicted hi-res bitmaps are closed', async () => {
      useFakeTimeouts()
      const net = controllableFetch()
      controller = createViewerController({ canvas: canvasOfWidth(1920), frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      const bitmaps: ImageBitmap[] = []
      for (let i = 0; i < 7; i++) {
        if (i > 0) controller.rotateBy(1)
        await vi.advanceTimersByTimeAsync(200)
        const bitmap = fakeBitmap(1600, 1000)
        bitmaps.push(bitmap)
        net.resolve(HIGH[i], bitmap)
        await vi.advanceTimersByTimeAsync(0)
      }

      const closed = bitmaps.filter((bitmap) => vi.mocked(bitmap.close).mock.calls.length > 0)
      expect(closed).toEqual([bitmaps[0]])
    })

    test('dispose closes cached hi-res bitmaps', async () => {
      useFakeTimeouts()
      const net = controllableFetch()
      controller = createViewerController({ canvas: canvasOfWidth(1920), frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      await vi.advanceTimersByTimeAsync(200)
      const bitmap = fakeBitmap(1600, 1000)
      net.resolve(HIGH[0], bitmap)
      await vi.advanceTimersByTimeAsync(0)

      controller.dispose()
      controller = null

      expect(bitmap.close).toHaveBeenCalled()
    })
  })

  describe('setVariant', () => {
    const STONE = { low: LOW.map((url) => `/stone${url}`), high: HIGH.map((url) => `/stone${url}`) }
    const FJORD = { low: LOW.map((url) => `/fjord${url}`), high: HIGH.map((url) => `/fjord${url}`) }

    test('setVariant closes old bitmaps before loading new ones', async () => {
      const events: string[] = []
      const fetchBitmap: FetchBitmap = (url) => {
        events.push(`fetch ${url}`)
        if (!url.startsWith('/stone/f/800/frame-0.')) return new Promise(() => {})
        const bitmap = fakeBitmap()
        vi.mocked(bitmap.close).mockImplementation(() => events.push('close stone'))
        return Promise.resolve(bitmap)
      }
      const canvas = createCanvas()
      controller = createViewerController({ canvas, frames: STONE, label: 'Rotate', fetchBitmap })
      await vi.waitFor(() => {
        flushFrames()
        expect(canvas.dataset.drawnSrc).toBe(STONE.low[0])
      })

      controller.setVariant(FJORD)

      const closed = events.indexOf('close stone')
      const firstFjord = events.findIndex((event) => event.startsWith('fetch /fjord/'))
      expect(closed).toBeGreaterThan(-1)
      expect(firstFjord).toBeGreaterThan(closed)
    })

    test("aborts the old colour's frame requests, and one that still arrives is closed, never drawn", async () => {
      const net = controllableFetch()
      const canvas = createCanvas()
      controller = createViewerController({ canvas, frames: STONE, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      const stone = net.urls().map((url) => net.find(url))
      expect(stone).toHaveLength(6)

      controller.setVariant(FJORD)
      expect(stone.every((request) => request?.signal.aborted)).toBe(true)
      const late = fakeBitmap()
      net.resolve(STONE.low[0], late)
      net.resolve(FJORD.low[0], fakeBitmap())
      await vi.waitFor(() => {
        flushFrames()
        expect(canvas.dataset.drawnSrc).toBe(FJORD.low[0])
      })

      expect(late.close).toHaveBeenCalled()
      expect(net.urls().slice(6).every((url) => url.startsWith('/fjord/'))).toBe(true)
    })

    test('drops a hi-res result that arrives after setVariant()', async () => {
      useFakeTimeouts()
      const net = controllableFetch()
      const canvas = canvasOfWidth(1920)
      controller = createViewerController({ canvas, frames: STONE, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      await vi.advanceTimersByTimeAsync(200)
      const stoneRequest = net.find(STONE.high[0])
      expect(stoneRequest).toBeDefined()

      controller.setVariant(FJORD)
      const late = fakeBitmap(1600, 1000)
      net.resolve(STONE.high[0], late)
      await vi.advanceTimersByTimeAsync(0)
      net.resolve(FJORD.low[0], fakeBitmap())
      await vi.advanceTimersByTimeAsync(0)
      flushFrames()

      expect(stoneRequest?.signal.aborted).toBe(true)
      expect(late.close).toHaveBeenCalled()
      expect(canvas.dataset.drawnSrc).not.toContain('/stone/')
    })

    test('drops a late hi-res result of the old colour while zoomed', async () => {
      const net = controllableFetch()
      const canvas = canvasOfWidth(780)
      controller = createViewerController({ canvas, frames: STONE, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      controller.zoomIn()
      const stoneRequest = net.find(STONE.high[0])
      expect(stoneRequest).toBeDefined()

      controller.setVariant(FJORD)
      const late = fakeBitmap(1600, 1000)
      net.resolve(STONE.high[0], late)
      await Promise.resolve()
      net.resolve(FJORD.low[0], fakeBitmap())
      await vi.waitFor(() => {
        flushFrames()
        expect(canvas.dataset.drawnSrc).toBe(FJORD.low[0])
      })

      expect(stoneRequest?.signal.aborted).toBe(true)
      expect(late.close).toHaveBeenCalled()
      expect(net.urls()).toContain(FJORD.high[0])
    })

    test('keeps the old picture on screen until the new colour has a frame', async () => {
      const canvas = createCanvas()
      controller = createViewerController({
        canvas,
        frames: STONE,
        label: 'Rotate',
        fetchBitmap: (url) => (url === STONE.low[0] ? Promise.resolve(fakeBitmap()) : new Promise(() => {})),
      })
      await vi.waitFor(() => {
        flushFrames()
        expect(canvas.dataset.drawnSrc).toBe(STONE.low[0])
      })
      context.clearRect.mockClear()

      controller.setVariant(FJORD)
      flushFrames()

      expect(context.clearRect).not.toHaveBeenCalled()
    })

    test('closes the cached hi-res bitmaps of the old colour', async () => {
      useFakeTimeouts()
      const net = controllableFetch()
      controller = createViewerController({ canvas: canvasOfWidth(1920), frames: STONE, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      await vi.advanceTimersByTimeAsync(200)
      const cached = fakeBitmap(1600, 1000)
      net.resolve(STONE.high[0], cached)
      await vi.advanceTimersByTimeAsync(0)

      controller.setVariant(FJORD)

      expect(cached.close).toHaveBeenCalled()
    })

    test('keeps the current angle when switching variant', () => {
      const net = controllableFetch()
      const canvas = createCanvas()
      controller = createViewerController({ canvas, frames: STONE, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      controller.rotateBy(5)

      controller.setVariant(FJORD)

      expect(canvas.getAttribute('aria-valuenow')).toBe('25')
      expect(net.urls().find((url) => url.startsWith('/fjord/'))).toBe(FJORD.low[5])
    })

    test('keeps the zoom and fetches the new colour sharp at once', () => {
      const net = controllableFetch()
      const canvas = canvasOfWidth(780)
      controller = createViewerController({ canvas, frames: STONE, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      controller.zoomIn()

      controller.setVariant(FJORD)

      expect(canvas.dataset.scale).toBe('1.5')
      expect(net.urls()).toContain(FJORD.high[0])
    })

    test('reports fresh progress for the new colour', async () => {
      const states: ViewerState[] = []
      controller = createViewerController({
        canvas: createCanvas(),
        frames: STONE,
        label: 'Rotate',
        fetchBitmap: (url) => (url === STONE.low[0] ? Promise.resolve(fakeBitmap()) : new Promise(() => {})),
        onState: (state) => states.push(state),
      })
      await vi.waitFor(() => expect(states.at(-1)?.loaded).toBe(1))

      controller.setVariant(FJORD)

      expect(states.at(-1)).toMatchObject({ loaded: 0, failed: 0, total: 72 })
    })

    test('keeps the angle and updates aria-valuemax for a different frame count', () => {
      const canvas = createCanvas()
      controller = createViewerController({ canvas, frames: STONE, label: 'Rotate', fetchBitmap: fetchOnly([]) })
      controller.rotateBy(50) // 250°

      controller.setVariant({ low: FJORD.low.slice(0, 36), high: FJORD.high.slice(0, 36) })

      expect(canvas.getAttribute('aria-valuemax')).toBe('350')
      expect(canvas.getAttribute('aria-valuenow')).toBe('250')
    })

    test('ignores a switch to the frames it already shows', () => {
      const net = controllableFetch()
      controller = createViewerController({ canvas: createCanvas(), frames: STONE, label: 'Rotate', fetchBitmap: net.fetchBitmap })
      const requests = net.urls().length
      const first = net.find(STONE.low[0])

      controller.setVariant(STONE)

      expect(first?.signal.aborted).toBe(false)
      expect(net.urls()).toHaveLength(requests)
    })
  })

  describe('resize', () => {
    test('redraws in the same task so the cleared canvas never shows', async () => {
      vi.stubGlobal('devicePixelRatio', 1)
      const canvas = createCanvas()
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([0]) })
      await vi.waitFor(() => {
        flushFrames()
        expect(canvas.dataset.drawnSrc).toBe(LOW[0])
      })
      context.drawImage.mockClear()

      resizeObservers[0].callback([{ contentRect: { width: 500, height: 300 } } as ResizeObserverEntry], {} as ResizeObserver)

      expect(canvas.width).toBe(500)
      expect(context.drawImage).toHaveBeenCalledTimes(1)
    })

    test('follows a pixel ratio change that keeps the CSS size, e.g. moving to another screen', async () => {
      // Each matchMedia query keeps its change listeners, so the test can play the browser.
      const listeners = new Map<string, Set<EventListener>>()
      vi.stubGlobal('matchMedia', (media: string) => {
        const set = listeners.get(media) ?? new Set<EventListener>()
        listeners.set(media, set)
        return {
          media,
          matches: true,
          addEventListener: (_type: string, listener: EventListener) => set.add(listener),
          removeEventListener: (_type: string, listener: EventListener) => set.delete(listener),
        }
      })
      const screenChange = (media: string) => {
        for (const listener of [...(listeners.get(media) ?? [])]) listener(new Event('change'))
      }
      vi.stubGlobal('devicePixelRatio', 1)
      const canvas = createCanvas()
      vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ width: 500, height: 300 } as DOMRect)
      controller = createViewerController({ canvas, frames: { low: LOW, high: HIGH }, label: 'Rotate', fetchBitmap: fetchOnly([0]) })
      resizeObservers[0].callback([{ contentRect: { width: 500, height: 300 } } as ResizeObserverEntry], {} as ResizeObserver)
      await vi.waitFor(() => {
        flushFrames()
        expect(canvas.dataset.drawnSrc).toBe(LOW[0])
      })
      expect(canvas.width).toBe(500)
      context.drawImage.mockClear()

      vi.stubGlobal('devicePixelRatio', 2)
      screenChange('(resolution: 1dppx)')

      expect([canvas.width, canvas.height]).toEqual([1000, 600])
      expect(context.drawImage).toHaveBeenCalledTimes(1)

      // It keeps listening at the new ratio, and stops on dispose.
      vi.stubGlobal('devicePixelRatio', 1)
      screenChange('(resolution: 2dppx)')
      expect(canvas.width).toBe(500)
      controller.dispose()
      controller = null
      expect([...listeners.values()].every((set) => set.size === 0)).toBe(true)
    })
  })
})
