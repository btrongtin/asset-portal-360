export interface Point {
  x: number
  y: number
}

export interface TimedPoint extends Point {
  /** When the pointer should be here, since the drag started. */
  atMs: number
}

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)

/**
 * A hand-paced drag: speeds up, then slows down before letting go, one point per display frame.
 * Playwright's `steps` option moves as fast as it can, which reads as a jump on video.
 */
export function dragPath(from: Point, to: Point, durationMs: number, stepMs = 16): TimedPoint[] {
  const count = Math.ceil(durationMs / stepMs)
  return Array.from({ length: count + 1 }, (_, i) => {
    const atMs = Math.min(i * stepMs, durationMs)
    const eased = easeInOutCubic(atMs / durationMs)
    return { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased, atMs }
  })
}
