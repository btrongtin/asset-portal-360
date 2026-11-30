import { expect, test } from 'vitest'
import { FRAME_COUNT, axisAlignedFrames, frameYaw } from './turntable.ts'

test('72 frames make one full turn in 5° steps', () => {
  expect(FRAME_COUNT).toBe(72)
  expect(frameYaw(1)).toBeCloseTo((-5 * Math.PI) / 180)
})

test('frame i turns the model clockwise (seen from above) by i × 5°', () => {
  expect(frameYaw(0)).toBeCloseTo(0)
  expect(frameYaw(18)).toBeCloseTo(-Math.PI / 2)
  expect(frameYaw(36)).toBeCloseTo(-Math.PI)
})

test('lists the frames where the model axes are parallel to the image plane', () => {
  // Camera 35° right of the front: yaw ≡ 35° (mod 90°) at frames 11, 29, 47, 65.
  expect(axisAlignedFrames(35)).toEqual([11, 29, 47, 65])
  expect(axisAlignedFrames(0)).toEqual([0, 18, 36, 54])
})
