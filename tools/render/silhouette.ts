/** A pixel darker than this (average of R, G, B) belongs to the object. */
const OBJECT_THRESHOLD = 128

export interface Silhouette {
  /** Horizontal centre of the object's bounding box, in pixels. */
  centerX: number
  /** Lowest row that contains the object. */
  bottomY: number
}

/** Measures a dark object on a white background (RGBA, row-major). */
export function analyzeSilhouette(rgba: Uint8ClampedArray, width: number, height: number): Silhouette {
  let minX = Infinity
  let maxX = -Infinity
  let bottomY = -1

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if ((rgba[i] + rgba[i + 1] + rgba[i + 2]) / 3 >= OBJECT_THRESHOLD) continue
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      bottomY = y
    }
  }

  if (bottomY < 0) throw new Error('Silhouette has no object pixels')
  return { centerX: (minX + maxX) / 2, bottomY }
}
