/** What a pointer move means, in canvas px. Deltas are since the previous move. */
export type GestureIntent =
  | { type: 'rotate'; dx: number }
  | { type: 'pan'; dx: number; dy: number }
  | { type: 'pinch'; factor: number; focal: { x: number; y: number } }
  | { type: 'none' }

export interface GestureTracker {
  down(id: number, x: number, y: number): void
  move(id: number, x: number, y: number, zoomed: boolean): GestureIntent
  up(id: number): void
  readonly pointerCount: number
}

interface TrackedPointer {
  x: number
  y: number
  /** Set when the pointer stops being part of a pinch: its next move only sets a new baseline. */
  rebase: boolean
}

/**
 * Turns raw pointers into one gesture: one pointer rotates (or pans while zoomed),
 * the first two pointers pinch, any further pointers are ignored.
 */
export function createGestureTracker(): GestureTracker {
  const pointers = new Map<number, TrackedPointer>()

  function pinchPair(): [TrackedPointer, TrackedPointer] | null {
    const [a, b] = pointers.values()
    return a && b ? [a, b] : null
  }

  return {
    down(id, x, y) {
      pointers.set(id, { x, y, rebase: false })
    },
    move(id, x, y, zoomed) {
      const pointer = pointers.get(id)
      if (!pointer) return { type: 'none' }

      const pair = pinchPair()
      if (pair) {
        if (!pair.includes(pointer)) return { type: 'none' }
        const before = Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y)
        pointer.x = x
        pointer.y = y
        const after = Math.hypot(pair[0].x - pair[1].x, pair[0].y - pair[1].y)
        return {
          type: 'pinch',
          factor: before === 0 ? 1 : after / before,
          focal: { x: (pair[0].x + pair[1].x) / 2, y: (pair[0].y + pair[1].y) / 2 },
        }
      }

      const dx = pointer.rebase ? 0 : x - pointer.x
      const dy = pointer.rebase ? 0 : y - pointer.y
      pointer.x = x
      pointer.y = y
      pointer.rebase = false
      return zoomed ? { type: 'pan', dx, dy } : { type: 'rotate', dx }
    },
    up(id) {
      const wasPinching = pointers.size >= 2
      pointers.delete(id)
      if (wasPinching && pointers.size === 1) for (const pointer of pointers.values()) pointer.rebase = true
    },
    get pointerCount() {
      return pointers.size
    },
  }
}
