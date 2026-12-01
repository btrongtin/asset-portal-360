/**
 * What the recording script saw and when: the contract between the scripted take and the edit.
 * Every cut, caption, callout and zoom in the video is placed from these marks, never typed in by hand.
 */

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** The script's steps, in the order they happen in the take. */
export const MARK_IDS = [
  'hook-start',
  'hook-end',
  'drag-start',
  'zoom-sharp',
  'colour-done',
  'dialog-open',
  'ready',
  'download-start',
  'drop',
  'lost',
  'restore',
  'resumed',
  'done',
  'log-shown',
  'end',
] as const

export type MarkId = (typeof MARK_IDS)[number]

export interface Mark {
  id: MarkId
  /** Since the screencast started. */
  ms: number
  /** Where the element the mark is about sat on screen, in take pixels. */
  box?: Box
  /** A value read off the screen at that moment, e.g. the percent a download stopped at. */
  value?: number
}

export interface Timeline {
  width: 1920
  height: 1080
  fps: 25
  marks: Mark[]
}

export interface TimelineRecorder {
  mark(id: MarkId, extra?: { box?: Box; value?: number }): void
  toJSON(): Timeline
}

/** Call right after the screencast starts: `now()` at this moment is the take's 0 ms. */
export function createTimeline(now: () => number): TimelineRecorder {
  const start = now()
  const marks: Mark[] = []
  return {
    mark(id, extra = {}) {
      if (marks.some((mark) => mark.id === id)) throw new Error(`Mark "${id}" was recorded twice`)
      marks.push({ id, ms: now() - start, ...extra })
    },
    toJSON: () => ({ width: 1920, height: 1080, fps: 25, marks: [...marks] }),
  }
}

export function markAt(timeline: Timeline, id: MarkId): Mark {
  const mark = timeline.marks.find((candidate) => candidate.id === id)
  if (!mark) throw new Error(`The take has no "${id}" mark: record it again`)
  return mark
}

const isMarkId = (id: unknown): id is MarkId => (MARK_IDS as readonly unknown[]).includes(id)

/** Checks a timeline.json read from disk before the edit trusts it. */
export function parseTimeline(json: unknown): Timeline {
  const data = json as Partial<Timeline> | null
  if (data?.width !== 1920 || data.height !== 1080 || data.fps !== 25) {
    throw new Error('timeline.json must describe a 1920x1080 take at 25 fps')
  }
  if (!Array.isArray(data.marks)) throw new Error('timeline.json has no marks')
  for (const mark of data.marks as unknown[]) {
    const { id, ms } = (mark ?? {}) as { id?: unknown; ms?: unknown }
    if (!isMarkId(id)) throw new Error(`Unknown mark "${String(id)}" in timeline.json`)
    if (typeof ms !== 'number' || ms < 0) throw new Error(`Mark "${id}" has no valid time`)
  }
  return data as Timeline
}
