import { expect, test } from 'vitest'
import { analyzeSilhouette } from './silhouette.ts'

function whiteImage(width: number, height: number): Uint8ClampedArray {
  return new Uint8ClampedArray(width * height * 4).fill(255)
}

function paintBlack(rgba: Uint8ClampedArray, width: number, x: number, y: number): void {
  const i = (y * width + x) * 4
  rgba[i] = rgba[i + 1] = rgba[i + 2] = 0
}

test('finds the horizontal centre and bottom row of a dark block on white', () => {
  const rgba = whiteImage(10, 10)
  for (let y = 3; y <= 7; y++) {
    for (let x = 2; x <= 5; x++) paintBlack(rgba, 10, x, y)
  }

  expect(analyzeSilhouette(rgba, 10, 10)).toEqual({ centerX: 3.5, bottomY: 7 })
})

test('throws when the image has no object in it', () => {
  expect(() => analyzeSilhouette(whiteImage(4, 4), 4, 4)).toThrow(/no object/i)
})
