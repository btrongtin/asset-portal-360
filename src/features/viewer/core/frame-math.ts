import { wrapIndex } from '@/shared/lib/math'

/** Angle in degrees shown by `frame` in a full turn of `frameCount` frames. */
export function frameToAngle(frame: number, frameCount: number): number {
  return (frame * 360) / frameCount
}

/** Frames to advance for a horizontal drag: dragging the full viewer width is one turn. */
export function dragToFrameOffset(deltaX: number, viewerWidth: number, frameCount: number): number {
  // `|| 0` turns Math.round's -0 into 0.
  return Math.round((deltaX / viewerWidth) * frameCount) || 0
}

/**
 * The loaded frame closest to `target`, searching both directions around the
 * circle (the earlier frame wins a tie), or null when nothing is loaded yet.
 */
export function nearestLoaded(target: number, frameCount: number, isLoaded: (i: number) => boolean): number | null {
  for (let distance = 0; distance <= frameCount / 2; distance++) {
    const before = wrapIndex(target - distance, frameCount)
    if (isLoaded(before)) return before
    const after = wrapIndex(target + distance, frameCount)
    if (isLoaded(after)) return after
  }
  return null
}
