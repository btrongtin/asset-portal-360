import { interpolate } from 'remotion'

const FADE_FRAMES = 6

/** 0 → 1 over the first frames of a sequence and back to 0 over its last ones. */
export function fadeInOut(frame: number, duration: number, fade = FADE_FRAMES): number {
  return interpolate(frame, [0, fade, duration - fade, duration], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  })
}
