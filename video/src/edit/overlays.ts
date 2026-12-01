import { type Box, markAt, type MarkId, type Timeline } from '../../shared/timeline.ts'
import { type Cut, sceneStart, sourceMsToFrame } from './cuts.ts'

/** Two seconds at 25 fps: the shortest time a caption stays up. */
export const MIN_CAPTION_FRAMES = 50
const MAX_ZOOM = 1.3

export interface Caption {
  text: string
  sub?: string
  from: number
  to: number
}

export interface Callout {
  text: string
  box: Box
  from: number
  to: number
}

export interface Zoom {
  box: Box
  scale: number
  from: number
  to: number
}

/** The frame of the final video where the take reaches `id`. */
function frameOf(timeline: Timeline, cuts: Cut[], id: MarkId): number {
  const frame = sourceMsToFrame(cuts, markAt(timeline, id).ms)
  if (frame === null) throw new Error(`Mark "${id}" falls outside the edit`)
  return frame
}

function boxOf(timeline: Timeline, id: MarkId): Box {
  const { box } = markAt(timeline, id)
  if (!box) throw new Error(`Mark "${id}" was recorded without a box`)
  return box
}

export function captionsFor(timeline: Timeline, cuts: Cut[]): Caption[] {
  const at = (id: MarkId) => frameOf(timeline, cuts, id)
  // The percent the tray itself showed, so the caption never contradicts the screen.
  const lostAt = markAt(timeline, 'lost').value
  if (lostAt === undefined) throw new Error('Mark "lost" has no percent')

  const captions: Array<Caption & { anchor: MarkId | null }> = [
    {
      text: 'Canvas 360° viewer: drag, zoom, switch colours',
      from: sceneStart('viewer'),
      to: sceneStart('export'),
      anchor: null,
    },
    { text: 'Exports run in the background', from: sceneStart('export'), to: sceneStart('resume'), anchor: null },
    { text: 'Progress from real bytes', from: sceneStart('resume'), to: at('drop'), anchor: 'drop' },
    {
      text: `Resumes from ${lostAt}%, not from zero`,
      sub: 'Simulated drop · real recovery: HTTP Range request → 206 Partial Content',
      from: at('resumed'),
      to: sceneStart('proof'),
      anchor: 'resumed',
    },
  ]
  for (const { text, from, to, anchor } of captions) {
    if (to - from < MIN_CAPTION_FRAMES) {
      throw new Error(`"${text}" would show for ${to - from} frames (mark "${anchor}"): record the take again`)
    }
  }
  return captions.map(({ anchor: _anchor, ...caption }) => caption)
}

export function calloutsFor(timeline: Timeline, cuts: Cut[]): Callout[] {
  const sharp = frameOf(timeline, cuts, 'zoom-sharp')
  return [
    { text: '1600px loaded for this angle only', box: boxOf(timeline, 'zoom-sharp'), from: sharp, to: sharp + 50 },
    {
      text: '206 Partial Content: resumed, not restarted',
      box: boxOf(timeline, 'log-shown'),
      from: frameOf(timeline, cuts, 'log-shown'),
      to: sceneStart('proof'),
    },
  ]
}

export function zoomsFor(timeline: Timeline, cuts: Cut[]): Zoom[] {
  const sharp = frameOf(timeline, cuts, 'zoom-sharp')
  return [
    { box: boxOf(timeline, 'zoom-sharp'), scale: 1.2, from: sharp - 10, to: sharp + 50 },
    { box: boxOf(timeline, 'log-shown'), scale: MAX_ZOOM, from: frameOf(timeline, cuts, 'log-shown'), to: sceneStart('proof') },
  ]
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/**
 * Scale about the top-left corner, then shift so the box sits in the middle of the frame, but never
 * so far that the scaled take stops covering the frame.
 */
export function zoomTransform(
  box: Box,
  scale: number,
  frame: { width: number; height: number },
): { scale: number; translateX: number; translateY: number } {
  const centreX = box.x + box.width / 2
  const centreY = box.y + box.height / 2
  return {
    scale,
    translateX: clamp(frame.width / 2 - scale * centreX, frame.width * (1 - scale), 0),
    translateY: clamp(frame.height / 2 - scale * centreY, frame.height * (1 - scale), 0),
  }
}
