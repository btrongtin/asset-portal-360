import { clamp } from '@/shared/lib/math'
import type { Rect } from './canvas-size'

export const MAX_ZOOM = 4

/**
 * How far the image is zoomed and which point of it sits in the middle of the view.
 * The centre is in normalised image coordinates (0..1 on both axes).
 */
export interface ViewTransform {
  scale: number
  centerX: number
  centerY: number
}

/** A point normalised to the visible part of the image: (0, 0) top left, (1, 1) bottom right. */
export interface ViewPoint {
  x: number
  y: number
}

export const IDENTITY: ViewTransform = { scale: 1, centerX: 0.5, centerY: 0.5 }

export function sameTransform(a: ViewTransform, b: ViewTransform): boolean {
  return a.scale === b.scale && a.centerX === b.centerX && a.centerY === b.centerY
}

/** Keeps the scale in 1..MAX_ZOOM and the view inside the image. */
export function clampTransform(t: ViewTransform): ViewTransform {
  const scale = clamp(t.scale, 1, MAX_ZOOM)
  const half = 1 / (2 * scale)
  return { scale, centerX: clamp(t.centerX, half, 1 - half), centerY: clamp(t.centerY, half, 1 - half) }
}

/** Image coordinate shown at view position `v` along one axis. */
function imageAt(center: number, scale: number, v: number): number {
  return center + (v - 0.5) / scale
}

/** Multiplies the scale by `factor`, keeping the image point under `focal` where it is on screen. */
export function zoomAt(t: ViewTransform, factor: number, focal: ViewPoint): ViewTransform {
  const scale = clamp(t.scale * factor, 1, MAX_ZOOM)
  const anchorX = imageAt(t.centerX, t.scale, focal.x)
  const anchorY = imageAt(t.centerY, t.scale, focal.y)
  return clampTransform({
    scale,
    centerX: anchorX - (focal.x - 0.5) / scale,
    centerY: anchorY - (focal.y - 0.5) / scale,
  })
}

/** Moves the image by (`dx`, `dy`), normalised to the visible part, so it follows the pointer. */
export function panBy(t: ViewTransform, dx: number, dy: number): ViewTransform {
  return clampTransform({ scale: t.scale, centerX: t.centerX - dx / t.scale, centerY: t.centerY - dy / t.scale })
}

/** The part of an `imageW` × `imageH` image the view shows, in image pixels. */
export function sourceRect(t: ViewTransform, imageW: number, imageH: number): Rect {
  const width = imageW / t.scale
  const height = imageH / t.scale
  return { x: t.centerX * imageW - width / 2, y: t.centerY * imageH - height / 2, width, height }
}
