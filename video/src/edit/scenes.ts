import type { MarkId } from '../../shared/timeline.ts'

export type SceneId = 'title' | 'viewer' | 'export' | 'resume' | 'proof'

/** A stretch of the take, from one mark to another, given `frames` of the final video. */
export interface SpanSpec {
  from: MarkId
  to: MarkId
  frames: number
}

export interface SceneSpec {
  id: SceneId
  frames: number
  /** Add up to `frames`; empty for a scene drawn without the take. */
  spans: SpanSpec[]
}

/**
 * The 30-second edit at 25 fps. The resume scene gets the most time: resuming with HTTP Range,
 * proven in the request log, is the part a viewer cannot see anywhere else.
 * Span lengths follow the recorded take, so each one plays at (close to) real speed.
 */
export const SCENES: SceneSpec[] = [
  { id: 'title', frames: 63, spans: [{ from: 'hook-start', to: 'hook-end', frames: 63 }] },
  { id: 'viewer', frames: 162, spans: [{ from: 'drag-start', to: 'colour-done', frames: 162 }] },
  { id: 'export', frames: 100, spans: [{ from: 'dialog-open', to: 'ready', frames: 100 }] },
  {
    id: 'resume',
    frames: 300,
    spans: [
      { from: 'download-start', to: 'lost', frames: 120 },
      { from: 'lost', to: 'restore', frames: 40 },
      { from: 'restore', to: 'done', frames: 62 },
      { from: 'done', to: 'end', frames: 78 },
    ],
  },
  { id: 'proof', frames: 125, spans: [] },
]
