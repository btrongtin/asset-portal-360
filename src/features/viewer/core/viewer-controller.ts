/**
 * Framework-agnostic 360° viewer: owns the canvas, its listeners, the frame store
 * and the draw loop. React only creates it and disposes it.
 */
import { wrapIndex } from '@/shared/lib/math'
import { canvasPixelSize, fitContain } from './canvas-size'
import { createFrameStore, type FetchBitmap, type FrameStore } from './frame-store'
import { dragToFrameOffset, frameToAngle, nearestLoaded } from './frame-math'
import { createVelocityTracker, INERTIA_MIN_VELOCITY, stepInertia, type VelocityTracker } from './inertia'
import { buildPreloadOrder } from './preload-order'

/** Frame URLs from the API: `low` = 800px for rotating, `high` = 1600px for zoom (M3). */
export interface ViewerFrames {
  low: string[]
  high: string[]
}

export interface ViewerState {
  frame: number
  angle: number
  scale: number
  loaded: number
  /** Frames skipped after every retry; loading is finished when loaded + failed === total. */
  failed: number
  total: number
}

export interface ViewerControllerOptions {
  canvas: HTMLCanvasElement
  frames: ViewerFrames
  label: string
  fetchBitmap?: FetchBitmap
  /** prefers-reduced-motion: no inertia after a flick. */
  reducedMotion?: boolean
  onState?: (state: ViewerState) => void
}

export interface ViewerController {
  setVariant(frames: ViewerFrames): void
  rotateBy(steps: number): void
  zoomIn(): void
  zoomOut(): void
  dispose(): void
}

/**
 * Frame i shows the model turned −i·5° (clockwise seen from above), so dragging
 * right has to go back through the frames for the front of the sofa to follow the hand.
 */
const DRAG_DIRECTION = -1

/** A rotation measured from where it started: the frame then, plus px moved since. */
interface Spin {
  startFrame: number
  offsetX: number
}

interface Drag extends Spin {
  pointerId: number
  startX: number
  tracker: VelocityTracker
}

interface Inertia extends Spin {
  velocity: number
  lastTime: number
}

export function createViewerController({
  canvas,
  frames: initialFrames,
  label,
  fetchBitmap,
  reducedMotion = false,
  onState,
}: ViewerControllerOptions): ViewerController {
  const context = canvas.getContext('2d')
  let frames = initialFrames
  let frame = 0
  let drag: Drag | null = null
  let inertia: Inertia | null = null
  let rafId = 0
  let inertiaRafId = 0
  let shownAngle: number | null = null
  let store: FrameStore = startStore()

  const frameCount = () => frames.low.length

  function startStore(): FrameStore {
    const next = createFrameStore({ urls: frames.low, fetchBitmap, onChange: () => changed() })
    next.start(buildPreloadOrder(frames.low.length, frame))
    return next
  }

  function state(): ViewerState {
    return {
      frame,
      angle: frameToAngle(frame, frameCount()),
      scale: 1,
      loaded: store.loaded,
      failed: store.failed,
      total: store.total,
    }
  }

  function updateAria(): void {
    const angle = frameToAngle(frame, frameCount())
    if (angle === shownAngle) return
    shownAngle = angle
    canvas.setAttribute('aria-valuenow', String(angle))
    canvas.setAttribute('aria-valuetext', `${angle}°`)
  }

  /** Something visible changed: refresh ARIA, notify, and draw on the next frame. */
  function changed(): void {
    updateAria()
    onState?.(state())
    if (!rafId) rafId = requestAnimationFrame(draw)
  }

  function draw(): void {
    rafId = 0
    if (!context) return
    const shown = store.isLoaded(frame) ? frame : nearestLoaded(frame, frameCount(), (i) => store.isLoaded(i))
    const bitmap = shown === null ? undefined : store.get(shown)
    context.clearRect(0, 0, canvas.width, canvas.height)
    if (shown === null || !bitmap) return
    const rect = fitContain(bitmap.width, bitmap.height, canvas.width, canvas.height)
    context.drawImage(bitmap, rect.x, rect.y, rect.width, rect.height)
    canvas.dataset.drawnSrc = frames.low[shown]
  }

  function goTo(next: number): void {
    const wrapped = wrapIndex(next, frameCount())
    if (wrapped === frame) return
    frame = wrapped
    changed()
  }

  function applySpin(spin: Spin): void {
    goTo(spin.startFrame + DRAG_DIRECTION * dragToFrameOffset(spin.offsetX, canvas.clientWidth || 1, frameCount()))
  }

  function stopInertia(): void {
    inertia = null
    if (inertiaRafId) cancelAnimationFrame(inertiaRafId)
    inertiaRafId = 0
  }

  function inertiaTick(time: number): void {
    inertiaRafId = 0
    if (!inertia) return
    const step = stepInertia(inertia.velocity, time - inertia.lastTime)
    inertia.velocity = step.velocity
    inertia.offsetX += step.deltaX
    inertia.lastTime = time
    applySpin(inertia)
    if (step.done) inertia = null
    else inertiaRafId = requestAnimationFrame(inertiaTick)
  }

  /** Lets the sofa keep turning after a flick and slow down, unless the user prefers reduced motion. */
  function startInertia(released: Drag): void {
    const velocity = released.tracker.velocity()
    if (reducedMotion || Math.abs(velocity) < INERTIA_MIN_VELOCITY) return
    inertia = { startFrame: released.startFrame, offsetX: released.offsetX, velocity, lastTime: performance.now() }
    inertiaRafId = requestAnimationFrame(inertiaTick)
  }

  function onPointerDown(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0) return
    stopInertia()
    const tracker = createVelocityTracker()
    tracker.add(event.clientX, performance.now())
    drag = { pointerId: event.pointerId, startX: event.clientX, startFrame: frame, offsetX: 0, tracker }
    try {
      canvas.setPointerCapture(event.pointerId)
    } catch {
      // The pointer may already be gone (e.g. a cancelled touch); dragging still works without capture.
    }
  }

  function onPointerMove(event: PointerEvent): void {
    if (!drag || event.pointerId !== drag.pointerId) return
    drag.tracker.add(event.clientX, performance.now())
    drag.offsetX = event.clientX - drag.startX
    applySpin(drag)
  }

  function onPointerEnd(event: PointerEvent): void {
    if (!drag || event.pointerId !== drag.pointerId) return
    const released = drag
    drag = null
    // A cancelled pointer was taken over by the browser (e.g. a scroll): no flick to continue.
    if (event.type === 'pointerup') {
      released.tracker.add(event.clientX, performance.now())
      startInertia(released)
    }
    try {
      canvas.releasePointerCapture(event.pointerId)
    } catch {
      // Already released by the browser.
    }
  }

  function onKeyDown(event: KeyboardEvent): void {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    goTo(frame + step)
  }

  const resizeObserver = new ResizeObserver(([entry]) => {
    const { width, height } = canvasPixelSize(entry.contentRect.width, entry.contentRect.height, window.devicePixelRatio)
    if (canvas.width === width && canvas.height === height) return
    canvas.width = width
    canvas.height = height
    changed()
  })

  const listeners: Array<[string, EventListener]> = [
    ['pointerdown', onPointerDown as EventListener],
    ['pointermove', onPointerMove as EventListener],
    ['pointerup', onPointerEnd as EventListener],
    ['pointercancel', onPointerEnd as EventListener],
    ['keydown', onKeyDown as EventListener],
  ]

  canvas.setAttribute('role', 'slider')
  canvas.tabIndex = 0
  canvas.setAttribute('aria-label', label)
  canvas.setAttribute('aria-valuemin', '0')
  canvas.setAttribute('aria-valuemax', String(frameToAngle(frameCount() - 1, frameCount())))
  canvas.dataset.scale = '1'
  // Vertical swipes keep scrolling the page at 1×; horizontal ones turn the sofa.
  canvas.style.touchAction = 'pan-y'
  for (const [type, listener] of listeners) canvas.addEventListener(type, listener)
  resizeObserver.observe(canvas)
  changed()

  return {
    setVariant(next) {
      store.dispose()
      frames = next
      store = startStore()
      delete canvas.dataset.drawnSrc
      changed()
    },
    rotateBy(steps) {
      goTo(frame + steps)
    },
    zoomIn() {
      // Zoom arrives in M3.
    },
    zoomOut() {
      // Zoom arrives in M3.
    },
    dispose() {
      for (const [type, listener] of listeners) canvas.removeEventListener(type, listener)
      resizeObserver.disconnect()
      if (rafId) cancelAnimationFrame(rafId)
      rafId = 0
      stopInertia()
      store.dispose()
    },
  }
}
