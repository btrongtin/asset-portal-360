import { describe, expect, it } from 'vitest'
import { MARK_IDS, type MarkId, type Timeline } from '../../shared/timeline.ts'
import { buildCuts, sceneStart, sourceMsToFrame } from './cuts.ts'
import { SCENES, type SceneSpec } from './scenes.ts'

/** A take with every mark one second apart, starting at 1 s, unless given. */
function take(overrides: Partial<Record<MarkId, number>> = {}, drop: MarkId[] = []): Timeline {
  const marks = MARK_IDS.filter((id) => !drop.includes(id)).map((id, i) => ({ id, ms: overrides[id] ?? 1000 * (i + 1) }))
  return { width: 1920, height: 1080, fps: 25, marks }
}

const oneSpan = (frames: number): SceneSpec[] => [
  { id: 'title', frames, spans: [{ from: 'hook-start', to: 'hook-end', frames }] },
]

describe('SCENES', () => {
  it('fills exactly 30 seconds at 25 fps', () => {
    expect(SCENES.reduce((sum, scene) => sum + scene.frames, 0)).toBe(750)
  })

  it("gives each scene spans that add up to the scene's length", () => {
    for (const scene of SCENES.filter((candidate) => candidate.spans.length > 0)) {
      expect(scene.spans.reduce((sum, span) => sum + span.frames, 0)).toBe(scene.frames)
    }
  })
})

describe('buildCuts', () => {
  it('lays the cuts end to end, leaving the proof card for the last 125 frames', () => {
    const cuts = buildCuts(take())
    let next = 0
    for (const cut of cuts) {
      expect(cut.startFrame).toBe(next)
      next += cut.frames
    }
    expect(next + 125).toBe(750)
  })

  it('speeds up a span whose source is longer than its slot', () => {
    const [cut] = buildCuts(take({ 'hook-start': 0, 'hook-end': 4000 }), oneSpan(50))
    expect(cut).toMatchObject({ sourceStartMs: 0, sourceEndMs: 4000, rate: 2, playFrames: 50 })
  })

  it('plays a short span at normal speed and holds its last frame, never slow motion', () => {
    const [cut] = buildCuts(take({ 'hook-start': 0, 'hook-end': 1000 }), oneSpan(40))
    expect(cut).toMatchObject({ rate: 1, playFrames: 25, frames: 40 })
  })

  it('names the mark the take is missing', () => {
    expect(() => buildCuts(take({}, ['lost']))).toThrow(/lost/)
  })
})

describe('sourceMsToFrame', () => {
  const cuts = buildCuts(take({ 'hook-start': 0, 'hook-end': 4000 }), oneSpan(50))

  it('maps a moment of the take to the frame it shows up on, through a speed-up', () => {
    // 1 s into a 2x cut: 25 source frames, shown in 12.5 output frames.
    expect(sourceMsToFrame(cuts, 1000)).toBe(12)
  })

  it('is null for a moment the edit leaves out', () => {
    expect(sourceMsToFrame(cuts, 4500)).toBeNull()
  })
})

describe('sceneStart', () => {
  it('starts the resume scene after title, viewer and export', () => {
    expect(sceneStart('resume')).toBe(63 + 162 + 100)
  })
})
