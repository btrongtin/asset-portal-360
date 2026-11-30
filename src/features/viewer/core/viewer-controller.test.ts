// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { FetchBitmap } from './frame-store'
import { createViewerController, type ViewerController, type ViewerState } from './viewer-controller'

const LOW = Array.from({ length: 72 }, (_, i) => `/f/800/frame-${i}.webp`)
const HIGH = Array.from({ length: 72 }, (_, i) => `/f/1600/frame-${i}.webp`)

let rafCallbacks = new Map<number, FrameRequestCallback>()
let nextRafId = 1
let controller: ViewerController | null = null

function flushFrames(): void {
  const callbacks = [...rafCallbacks.values()]
  rafCallbacks = new Map()
  for (const callback of callbacks) callback(performance.now())
}

function fakeBitmap(): ImageBitmap {
  return { width: 800, height: 500, close: vi.fn() } as unknown as ImageBitmap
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

/** A 720 px wide canvas: 10 px of drag is one frame. */
function createWideCanvas(): HTMLCanvasElement {
  const canvas = createCanvas()
  Object.defineProperty(canvas, 'clientWidth', { value: 720 })
  return canvas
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
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn()
      disconnect = vi.fn()
    },
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    clearRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D)
})

afterEach(() => {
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
})
