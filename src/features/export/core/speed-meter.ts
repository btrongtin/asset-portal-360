/** A speed is shown only after this much data, so the first chunks do not give a wild guess. */
const MIN_SPAN_MS = 1000

export interface SpeedMeter {
  /** `bytes` arrived at time `t` (ms). */
  add(bytes: number, t: number): void
  /**
   * Average over the window that ends at `now` (default: when the last bytes arrived), or null
   * until it has seen MIN_SPAN_MS of data. Read later than the last bytes, a stall slows it
   * down, and a window in which nothing arrived reads null: nothing measured.
   */
  bytesPerSecond(now?: number): number | null
  reset(): void
}

/** Download speed from the bytes that really arrived over the last `windowMs`. */
export function createSpeedMeter(windowMs = 3000): SpeedMeter {
  let samples: { bytes: number; t: number }[] = []

  /** Index of the sample that marks where the window ending at `now` begins. */
  function windowStart(now: number): number {
    let start = 0
    while (start < samples.length - 1 && samples[start + 1].t <= now - windowMs) start++
    return start
  }

  return {
    add(bytes, t) {
      samples.push({ bytes, t })
      // Keep one sample at or before the window start: it marks where the window's bytes begin.
      samples = samples.slice(windowStart(t))
    },
    bytesPerSecond(now = samples.at(-1)?.t ?? 0) {
      const inWindow = samples.slice(windowStart(now))
      if (inWindow.length < 2) return null
      const span = now - inWindow[0].t
      if (inWindow[inWindow.length - 1].t - inWindow[0].t < MIN_SPAN_MS) return null
      const bytes = inWindow.slice(1).reduce((sum, sample) => sum + sample.bytes, 0)
      return (bytes / span) * 1000
    },
    reset() {
      samples = []
    },
  }
}
