export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Maps any integer index onto 0..length-1, wrapping in both directions. */
export function wrapIndex(index: number, length: number): number {
  return ((index % length) + length) % length
}

export function lerp(from: number, to: number, t: number): number {
  return from + (to - from) * t
}

/** Hermite step: 0 at or below `edge0`, 1 at or above `edge1`, smooth in between. */
export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}
