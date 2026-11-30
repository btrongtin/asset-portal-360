/** A speed is shown only after this much data, so the first chunks do not give a wild guess. */
const MIN_SPAN_MS = 1000

export interface SpeedMeter {
  /** `bytes` arrived at time `t` (ms). */
  add(bytes: number, t: number): void
  /** Average over the window, or null until it has seen MIN_SPAN_MS of data. */
  bytesPerSecond(): number | null
  reset(): void
}

/** Download speed from the bytes that really arrived over the last `windowMs`. */
export function createSpeedMeter(windowMs = 3000): SpeedMeter {
  let samples: { bytes: number; t: number }[] = []

  return {
    add(bytes, t) {
      samples.push({ bytes, t })
      // Keep one sample at or before the window start: it marks where the window's bytes begin.
      while (samples.length > 2 && samples[1].t <= t - windowMs) samples.shift()
    },
    bytesPerSecond() {
      if (samples.length < 2) return null
      const span = samples[samples.length - 1].t - samples[0].t
      if (span < MIN_SPAN_MS) return null
      const bytes = samples.slice(1).reduce((sum, sample) => sum + sample.bytes, 0)
      return (bytes / span) * 1000
    },
    reset() {
      samples = []
    },
  }
}
