import { Freeze, OffthreadVideo, Sequence, staticFile } from 'remotion'
import type { Cut } from '../edit/cuts.ts'

/** One cut of the take: plays at its rate, then holds its last frame if the slot is longer. */
export function TakeClip({ cut }: { cut: Cut }) {
  const video = (
    <OffthreadVideo
      src={staticFile('take.webm')}
      trimBefore={Math.round((cut.sourceStartMs * 25) / 1000)}
      playbackRate={cut.rate}
      muted
    />
  )
  if (cut.playFrames >= cut.frames) return video
  return (
    <>
      <Sequence durationInFrames={cut.playFrames}>{video}</Sequence>
      <Sequence from={cut.playFrames}>
        <Freeze frame={cut.playFrames - 1}>{video}</Freeze>
      </Sequence>
    </>
  )
}
