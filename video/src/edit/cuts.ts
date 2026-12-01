import { markAt, type Timeline } from '../../shared/timeline.ts'
import { SCENES, type SceneId, type SceneSpec } from './scenes.ts'

const FPS = 25

/** One stretch of the take placed on the final timeline. */
export interface Cut {
  sceneId: SceneId
  /** First frame of the final video this cut covers. */
  startFrame: number
  frames: number
  sourceStartMs: number
  sourceEndMs: number
  /** Playback speed, never below 1: a short stretch holds its last frame instead of slowing down. */
  rate: number
  /** Frames that play before the last one is held. */
  playFrames: number
}

export function buildCuts(timeline: Timeline, scenes: SceneSpec[] = SCENES): Cut[] {
  const cuts: Cut[] = []
  let startFrame = 0
  for (const scene of scenes) {
    for (const span of scene.spans) {
      const sourceStartMs = markAt(timeline, span.from).ms
      const sourceEndMs = markAt(timeline, span.to).ms
      const sourceFrames = ((sourceEndMs - sourceStartMs) / 1000) * FPS
      const rate = Math.max(1, sourceFrames / span.frames)
      const playFrames = Math.min(span.frames, Math.round(sourceFrames / rate))
      cuts.push({ sceneId: scene.id, startFrame, frames: span.frames, sourceStartMs, sourceEndMs, rate, playFrames })
      startFrame += span.frames
    }
    // A scene without spans (the proof card) still takes its time on the timeline.
    if (scene.spans.length === 0) startFrame += scene.frames
  }
  return cuts
}

export function sceneStart(id: SceneId, scenes: SceneSpec[] = SCENES): number {
  let frame = 0
  for (const scene of scenes) {
    if (scene.id === id) return frame
    frame += scene.frames
  }
  throw new Error(`No scene "${id}"`)
}

/** The frame of the final video that shows the take at `ms`; null when the edit leaves that moment out. */
export function sourceMsToFrame(cuts: Cut[], ms: number): number | null {
  const cut = cuts.find((candidate) => ms >= candidate.sourceStartMs && ms <= candidate.sourceEndMs)
  if (!cut) return null
  const sourceFrames = ((ms - cut.sourceStartMs) / 1000) * FPS
  return cut.startFrame + Math.min(cut.playFrames, Math.floor(sourceFrames / cut.rate))
}
