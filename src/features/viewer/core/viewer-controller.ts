/**
 * Framework-agnostic 360° viewer: owns the canvas, its listeners, the frame store
 * and the draw loop. React only creates it and disposes it.
 */
import { createLruCache } from '@/shared/lib/lru'
import { clamp, wrapIndex } from '@/shared/lib/math'
import { canvasPixelSize, fitContain } from './canvas-size'
import { createFrameStore, defaultFetchBitmap, type FetchBitmap, type FrameStore } from './frame-store'
import { dragToFrameOffset, frameToAngle, nearestLoaded } from './frame-math'
import { createGestureTracker } from './gesture'
import { createVelocityTracker, INERTIA_MIN_VELOCITY, stepInertia, type VelocityTracker } from './inertia'
import { buildPreloadOrder } from './preload-order'
import { IDENTITY, panBy, sameTransform, sourceRect, zoomAt, type ViewPoint, type ViewTransform } from './zoom'

/** Frame URLs from the API: `low` = 800px for rotating, `high` = 1600px for zoom and idle sharpening. */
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

/** After the frame stops changing for this long, a wide canvas swaps in the 1600px frame. */
export const HIRES_IDLE_MS = 200
/** 1600px bitmaps kept for recently viewed angles (≈ 6.4 MB each). */
export const HIRES_CACHE_SIZE = 6
/** The low frames are 800px wide; a canvas wider than this needs the 1600px frame to look sharp. */
const LOW_FRAME_WIDTH = 800
/** Zoom step of the buttons and the +/- keys. */
const ZOOM_STEP = 1.5
/** Wheel zoom factor per pixel of deltaY (trackpad pinch arrives as ctrl + wheel with small deltas). */
const WHEEL_ZOOM_RATE = 0.002
const WHEEL_LINE_PX = 16
/** Frames are 16:10; used to place the image before any bitmap has loaded. */
const FRAME_ASPECT = { width: 1600, height: 1000 }
const CENTRE: ViewPoint = { x: 0.5, y: 0.5 }
/** Longest time one inertia step may cover (about four 60 Hz frames). */
const MAX_INERTIA_STEP_MS = 64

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
  tracker: VelocityTracker
}

interface Inertia extends Spin {
  velocity: number
  lastTime: number
}

interface HiresRequest {
  url: string
  controller: AbortController
}

export function createViewerController({
  canvas,
  frames: initialFrames,
  label,
  fetchBitmap = defaultFetchBitmap,
  reducedMotion = false,
  onState,
}: ViewerControllerOptions): ViewerController {
  const context = canvas.getContext('2d')
  const gesture = createGestureTracker()
  const hires = createLruCache<string, ImageBitmap>(HIRES_CACHE_SIZE, (_url, bitmap) => bitmap.close())
  let frames = initialFrames
  let frame = 0
  let transform: ViewTransform = IDENTITY
  /** The one-pointer rotation in progress (none while pinching or panning). */
  let drag: Drag | null = null
  let inertia: Inertia | null = null
  let hiresRequest: HiresRequest | null = null
  let hiresTimer: ReturnType<typeof setTimeout> | undefined
  let rafId = 0
  let inertiaRafId = 0
  let shownAngle: number | null = null
  let store: FrameStore = startStore()

  const frameCount = () => frames.low.length
  const zoomed = () => transform.scale > 1

  function startStore(): FrameStore {
    const next = createFrameStore({ urls: frames.low, fetchBitmap, onChange: () => changed() })
    next.start(buildPreloadOrder(frames.low.length, frame))
    return next
  }

  function state(): ViewerState {
    return {
      frame,
      angle: frameToAngle(frame, frameCount()),
      scale: transform.scale,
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

  /** Paints the 1600px frame of the current angle if cached, else the nearest loaded 800px frame. */
  function draw(): void {
    if (rafId) cancelAnimationFrame(rafId)
    rafId = 0
    if (!context) return
    const highUrl = frames.high[frame]
    const sharp = hires.get(highUrl)
    const shown = store.isLoaded(frame) ? frame : nearestLoaded(frame, frameCount(), (i) => store.isLoaded(i))
    const bitmap = sharp ?? (shown === null ? undefined : store.get(shown))
    // Nothing loaded yet (e.g. just after a colour switch): keep the last picture rather
    // than flash an empty stage. Canvas pixels hold no reference to the closed bitmaps.
    if (!bitmap) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    const target = fitContain(bitmap.width, bitmap.height, canvas.width, canvas.height)
    const source = sourceRect(transform, bitmap.width, bitmap.height)
    context.drawImage(bitmap, source.x, source.y, source.width, source.height, target.x, target.y, target.width, target.height)
    canvas.dataset.drawnSrc = sharp ? highUrl : frames.low[shown ?? frame]
  }

  // --- 1600px frames ---------------------------------------------------------

  function cancelHires(): void {
    clearTimeout(hiresTimer)
    hiresTimer = undefined
    hiresRequest?.controller.abort()
    hiresRequest = null
  }

  function loadHires(url: string): void {
    const controller = new AbortController()
    hiresRequest = { url, controller }
    fetchBitmap(url, controller.signal).then(
      (bitmap) => {
        if (controller.signal.aborted) {
          bitmap.close()
          return
        }
        hiresRequest = null
        hires.set(url, bitmap)
        if (url === frames.high[frame]) changed()
      },
      () => {
        // Aborted or failed: the 800px frame stays on screen.
        if (hiresRequest?.controller === controller) hiresRequest = null
      },
    )
  }

  /**
   * Fetches the sharp frame for the current angle: at once while zoomed, or once the
   * frame has held still for HIRES_IDLE_MS on a canvas with more pixels than the
   * 800px frame. A request for any other angle is aborted.
   */
  function scheduleHires(): void {
    const url = frames.high[frame]
    if (hiresRequest?.url === url) return
    cancelHires()
    if (!url || hires.has(url)) return
    if (zoomed()) loadHires(url)
    else if (canvas.width > LOW_FRAME_WIDTH) hiresTimer = setTimeout(() => loadHires(url), HIRES_IDLE_MS)
  }

  // --- rotation --------------------------------------------------------------

  function goTo(next: number): void {
    const wrapped = wrapIndex(next, frameCount())
    if (wrapped === frame) return
    frame = wrapped
    scheduleHires()
    changed()
  }

  function applySpin(spin: Spin): void {
    goTo(spin.startFrame + DRAG_DIRECTION * dragToFrameOffset(spin.offsetX, canvas.clientWidth || 1, frameCount()))
  }

  function startDrag(): Drag {
    const tracker = createVelocityTracker()
    tracker.add(0, performance.now())
    return { startFrame: frame, offsetX: 0, tracker }
  }

  function stopInertia(): void {
    inertia = null
    if (inertiaRafId) cancelAnimationFrame(inertiaRafId)
    inertiaRafId = 0
  }

  function inertiaTick(time: number): void {
    inertiaRafId = 0
    if (!inertia) return
    // A rAF time can precede the release event (negative step), and a hidden tab pauses
    // rAF for seconds: either would fling the sofa, so a step is kept to 0..64 ms.
    const step = stepInertia(inertia.velocity, clamp(time - inertia.lastTime, 0, MAX_INERTIA_STEP_MS))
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

  // --- zoom ------------------------------------------------------------------

  /** Where the image sits inside the canvas, in CSS px. */
  function imageBox() {
    return fitContain(FRAME_ASPECT.width, FRAME_ASPECT.height, canvas.clientWidth, canvas.clientHeight)
  }

  /** A point in canvas CSS px, normalised to the visible image and kept inside it. */
  function toViewPoint(x: number, y: number): ViewPoint {
    const box = imageBox()
    if (!box.width || !box.height) return CENTRE
    return { x: clamp((x - box.x) / box.width, 0, 1), y: clamp((y - box.y) / box.height, 0, 1) }
  }

  function setTransform(next: ViewTransform): void {
    if (sameTransform(next, transform)) return
    const wasZoomed = zoomed()
    transform = next
    canvas.dataset.scale = String(transform.scale)
    // Vertical swipes keep scrolling the page at 1×; while zoomed a drag pans the image instead.
    canvas.style.touchAction = zoomed() ? 'none' : 'pan-y'
    if (zoomed() !== wasZoomed) {
      stopInertia()
      drag = null
    }
    scheduleHires()
    changed()
  }

  function zoomAround(factor: number, focal: ViewPoint): void {
    setTransform(zoomAt(transform, factor, focal))
  }

  // --- input -----------------------------------------------------------------

  function localPoint(event: MouseEvent): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return
    stopInertia()
    const { x, y } = localPoint(event)
    gesture.down(event.pointerId, x, y)
    // The first pointer at 1× starts a rotation now, so the flick speed counts from the press;
    // a second pointer turns the gesture into a pinch and the rotation so far stays where it is.
    drag = gesture.pointerCount === 1 && !zoomed() ? startDrag() : null
    try {
      canvas.setPointerCapture(event.pointerId)
    } catch {
      // The pointer may already be gone (e.g. a cancelled touch); dragging still works without capture.
    }
  }

  function onPointerMove(event: PointerEvent): void {
    const { x, y } = localPoint(event)
    const intent = gesture.move(event.pointerId, x, y, zoomed())
    if (intent.type === 'rotate') {
      drag ??= startDrag()
      drag.offsetX += intent.dx
      drag.tracker.add(drag.offsetX, performance.now())
      applySpin(drag)
    } else if (intent.type === 'pan') {
      const box = imageBox()
      if (box.width && box.height) setTransform(panBy(transform, intent.dx / box.width, intent.dy / box.height))
    } else if (intent.type === 'pinch') {
      zoomAround(intent.factor, toViewPoint(intent.focal.x, intent.focal.y))
    }
  }

  function onPointerEnd(event: PointerEvent): void {
    const before = gesture.pointerCount
    gesture.up(event.pointerId)
    if (gesture.pointerCount === before) return
    try {
      canvas.releasePointerCapture(event.pointerId)
    } catch {
      // Already released by the browser.
    }
    const released = drag
    drag = null
    // Only the last pointer of a plain rotation flicks; a cancelled pointer was taken over
    // by the browser (e.g. a scroll), so there is nothing to continue.
    if (released && gesture.pointerCount === 0 && event.type === 'pointerup') {
      released.tracker.add(released.offsetX, performance.now())
      startInertia(released)
    }
  }

  function onWheel(event: WheelEvent): void {
    const deltaY = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * WHEEL_LINE_PX : event.deltaY
    const { x, y } = localPoint(event)
    const next = zoomAt(transform, Math.exp(-deltaY * WHEEL_ZOOM_RATE), toViewPoint(x, y))
    // A wheel that cannot zoom any further (down at 1×, up at MAX_ZOOM) scrolls the page,
    // so scrolling past the viewer never gets stuck; one that zooms must not scroll as well.
    if (sameTransform(next, transform)) return
    event.preventDefault()
    setTransform(next)
  }

  /** ARIA slider keys: Right/Up +5°, Left/Down −5°, Home first angle, End last angle; +/= and − zoom. */
  function onKeyDown(event: KeyboardEvent): void {
    // Ctrl/Cmd +/− is the browser's page zoom and Alt+← is Back: never take those over.
    if (event.ctrlKey || event.metaKey || event.altKey) return
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        goTo(frame + 1)
        break
      case 'ArrowLeft':
      case 'ArrowDown':
        goTo(frame - 1)
        break
      case 'Home':
        goTo(0)
        break
      case 'End':
        goTo(frameCount() - 1)
        break
      case '+':
      case '=':
        zoomAround(ZOOM_STEP, CENTRE)
        break
      case '-':
        zoomAround(1 / ZOOM_STEP, CENTRE)
        break
      default:
        return
    }
    event.preventDefault()
  }

  // --- size -----------------------------------------------------------------

  function resize(cssWidth: number, cssHeight: number): void {
    const { width, height } = canvasPixelSize(cssWidth, cssHeight, window.devicePixelRatio)
    if (canvas.width === width && canvas.height === height) return
    // Setting the size clears the canvas, so paint again in this same task: no blank frame.
    canvas.width = width
    canvas.height = height
    scheduleHires()
    draw()
  }

  const resizeObserver = new ResizeObserver(([entry]) => resize(entry.contentRect.width, entry.contentRect.height))

  /**
   * A new pixel ratio at the same CSS size (the window moved to another screen, or the page
   * was zoomed) fires no resize: watch the ratio itself, one query per ratio.
   */
  let ratioQuery: MediaQueryList | null = null
  function watchPixelRatio(): void {
    ratioQuery?.removeEventListener('change', onPixelRatioChange)
    ratioQuery = window.matchMedia?.(`(resolution: ${window.devicePixelRatio}dppx)`) ?? null
    ratioQuery?.addEventListener('change', onPixelRatioChange)
  }
  function onPixelRatioChange(): void {
    const box = canvas.getBoundingClientRect()
    resize(box.width, box.height)
    watchPixelRatio()
  }

  const listeners: Array<[string, EventListener, AddEventListenerOptions?]> = [
    ['pointerdown', onPointerDown as EventListener],
    ['pointermove', onPointerMove as EventListener],
    ['pointerup', onPointerEnd as EventListener],
    ['pointercancel', onPointerEnd as EventListener],
    ['keydown', onKeyDown as EventListener],
    // Not passive, or preventDefault() could not stop the page from scrolling.
    ['wheel', onWheel as EventListener, { passive: false }],
  ]

  canvas.setAttribute('role', 'slider')
  canvas.tabIndex = 0
  canvas.setAttribute('aria-label', label)
  canvas.setAttribute('aria-valuemin', '0')
  canvas.setAttribute('aria-valuemax', String(frameToAngle(frameCount() - 1, frameCount())))
  canvas.dataset.scale = '1'
  canvas.style.touchAction = 'pan-y'
  for (const [type, listener, options] of listeners) canvas.addEventListener(type, listener, options)
  resizeObserver.observe(canvas)
  watchPixelRatio()
  scheduleHires()
  changed()

  return {
    /**
     * Switches colour at the same angle and zoom. Everything of the old colour is
     * aborted and closed first, so a late response can never be drawn and two full
     * frame sets are never held at once.
     */
    setVariant(next) {
      if (next.low === frames.low && next.high === frames.high) return
      const angle = frameToAngle(frame, frameCount())
      store.dispose()
      cancelHires()
      hires.clear()
      frames = next
      frame = wrapIndex(Math.round((angle * frameCount()) / 360), frameCount())
      canvas.setAttribute('aria-valuemax', String(frameToAngle(frameCount() - 1, frameCount())))
      shownAngle = null
      delete canvas.dataset.drawnSrc
      store = startStore()
      scheduleHires()
      changed()
    },
    rotateBy(steps) {
      goTo(frame + steps)
    },
    zoomIn() {
      zoomAround(ZOOM_STEP, CENTRE)
    },
    zoomOut() {
      zoomAround(1 / ZOOM_STEP, CENTRE)
    },
    dispose() {
      for (const [type, listener, options] of listeners) canvas.removeEventListener(type, listener, options)
      resizeObserver.disconnect()
      ratioQuery?.removeEventListener('change', onPixelRatioChange)
      ratioQuery = null
      if (rafId) cancelAnimationFrame(rafId)
      rafId = 0
      stopInertia()
      cancelHires()
      hires.clear()
      store.dispose()
    },
  }
}
