/** Velocity is kept by this factor every 16 ms (one 60 Hz frame) of free spin. */
export const INERTIA_FRICTION = 0.95
/** Below this speed (px/ms) the spin is invisible, so it stops. */
export const INERTIA_MIN_VELOCITY = 0.02
const FRICTION_PERIOD_MS = 16

export interface VelocityTracker {
  add(x: number, t: number): void
  /** px/ms over the samples inside the window ending at the latest sample; 0 with fewer than two. */
  velocity(): number
}

/** Tracks pointer speed from recent samples only, so a slow start does not dull a fast flick. */
export function createVelocityTracker(windowMs = 100): VelocityTracker {
  let samples: Array<{ x: number; t: number }> = []
  return {
    add(x, t) {
      samples.push({ x, t })
      samples = samples.filter((sample) => sample.t >= t - windowMs)
    },
    velocity() {
      const first = samples[0]
      const last = samples.at(-1)
      if (!first || !last || last.t === first.t) return 0
      return (last.x - first.x) / (last.t - first.t)
    },
  }
}

/** Advances a free spin by `dtMs`: how far it moves and how fast it is afterwards. */
export function stepInertia(velocity: number, dtMs: number): { velocity: number; deltaX: number; done: boolean } {
  const next = velocity * INERTIA_FRICTION ** (dtMs / FRICTION_PERIOD_MS)
  return { velocity: next, deltaX: velocity * dtMs, done: Math.abs(next) < INERTIA_MIN_VELOCITY }
}
