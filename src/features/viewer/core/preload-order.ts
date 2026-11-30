import { wrapIndex } from '@/shared/lib/math'

/** Coarse-to-fine passes: every 8th frame first, so the viewer can rotate early. */
const STRIDES = [8, 4, 2, 1]

/** Order to fetch frames in, starting at `start`; every frame appears exactly once. */
export function buildPreloadOrder(frameCount: number, start = 0): number[] {
  const order: number[] = []
  const queued = new Set<number>()
  for (const stride of STRIDES) {
    for (let offset = 0; offset < frameCount; offset += stride) {
      const frame = wrapIndex(start + offset, frameCount)
      if (queued.has(frame)) continue
      queued.add(frame)
      order.push(frame)
    }
  }
  return order
}
