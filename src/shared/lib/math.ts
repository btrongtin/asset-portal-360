export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Maps any integer index onto 0..length-1, wrapping in both directions. */
export function wrapIndex(index: number, length: number): number {
  return ((index % length) + length) % length
}
