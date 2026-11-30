/**
 * Which settings produced each frame on disk, so a resumed run never keeps frames
 * from a preview with fewer samples, and a half-written file (killed mid-write, so
 * never recorded) is rendered again.
 */
import type { RenderMode } from './scene.ts'
import type { VariantId } from './variants.ts'

export interface FrameSettings {
  samples: number
  mode: Exclude<RenderMode, 'silhouette'>
}

/** `recordKey(variant, index)` → settings the frame was rendered with. */
export type RenderRecord = Record<string, FrameSettings>

export function recordKey(variant: VariantId, index: number): string {
  return `${variant}/${index}`
}

function sameSettings(a: FrameSettings | undefined, b: FrameSettings): boolean {
  return a !== undefined && a.samples === b.samples && a.mode === b.mode
}

export function framesToRender(
  frames: number[],
  variant: VariantId,
  settings: FrameSettings,
  record: RenderRecord,
  { force, onDisk }: { force: boolean; onDisk: (index: number) => boolean },
): number[] {
  return frames.filter(
    (index) => force || !onDisk(index) || !sameSettings(record[recordKey(variant, index)], settings),
  )
}

/** The settings shared by every listed frame, or null if any frame differs or is unrecorded. */
export function commonSettings(record: RenderRecord, keys: string[]): FrameSettings | null {
  const first = record[keys[0]]
  if (!first) return null
  return keys.every((key) => sameSettings(record[key], first)) ? first : null
}
