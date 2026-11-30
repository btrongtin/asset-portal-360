import { wrapIndex } from '../../src/shared/lib/math.ts'

export const FRAME_COUNT = 72

/** The fixed camera sits this far right of the sofa's front (frame 0 = three-quarter view). */
export const CAMERA_AZIMUTH_DEG = 35

const STEP_DEG = 360 / FRAME_COUNT
const STEP_RADIANS = (STEP_DEG * Math.PI) / 180
const FRAMES_PER_QUARTER_TURN = FRAME_COUNT / 4

/** Model rotation around Y for frame `index`; the camera never moves. */
export function frameYaw(index: number): number {
  return -index * STEP_RADIANS
}

/**
 * Frames in which the model's x or z axis is parallel to the image plane, for a
 * camera `azimuthDeg` to the right of the model's front. In these frames a sofa
 * centred on its bounding box must appear exactly centred.
 */
export function axisAlignedFrames(azimuthDeg: number): number[] {
  const first = wrapIndex(Math.round(-azimuthDeg / STEP_DEG), FRAMES_PER_QUARTER_TURN)
  return [0, 1, 2, 3].map((quarter) => first + quarter * FRAMES_PER_QUARTER_TURN)
}
