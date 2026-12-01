import { AbsoluteFill, Sequence } from 'remotion'
import type { Box } from '../shared/timeline.ts'
import { CaptionBar } from './components/CaptionBar.tsx'
import { Callout } from './components/Callout.tsx'
import { ProofCard } from './components/ProofCard.tsx'
import { SpeedBadge } from './components/SpeedBadge.tsx'
import { TakeClip } from './components/TakeClip.tsx'
import { TitleCard } from './components/TitleCard.tsx'
import { ZoomLayer } from './components/ZoomLayer.tsx'
import { type Cut, sceneStart } from './edit/cuts.ts'
import type { Callout as CalloutData, Caption, Zoom } from './edit/overlays.ts'
import { SCENES } from './edit/scenes.ts'
import { COLORS } from './theme.ts'

export type DemoVideoProps = {
  cuts: Cut[]
  captions: Caption[]
  callouts: CalloutData[]
  zooms: Zoom[]
  /** The 360 viewer's box in the take, for the opening. */
  viewer: Box
}

/** Below this the take plays at (close to) the speed it happened, and nothing needs saying. */
const LABEL_SPEED_ABOVE = 1.05
const sceneFrames = (id: string) => SCENES.find((scene) => scene.id === id)?.frames ?? 0

export function DemoVideo({ cuts, captions, callouts, zooms, viewer }: DemoVideoProps) {
  const titleFrames = sceneFrames('title')
  // The opening pushes in a little on the turning sofa.
  const allZooms = [{ box: viewer, scale: 1.15, from: 0, to: titleFrames }, ...zooms]
  return (
    <AbsoluteFill style={{ background: COLORS.paper }}>
      <ZoomLayer zooms={allZooms}>
        {cuts.map((cut) => (
          <Sequence key={cut.startFrame} from={cut.startFrame} durationInFrames={cut.frames}>
            <TakeClip cut={cut} />
          </Sequence>
        ))}
      </ZoomLayer>

      <Sequence durationInFrames={titleFrames}>
        <TitleCard viewer={viewer} zooms={allZooms} frames={titleFrames} />
      </Sequence>

      {callouts.map((callout) => (
        <Sequence key={callout.text} from={callout.from} durationInFrames={callout.to - callout.from}>
          <Callout callout={callout} zooms={allZooms} />
        </Sequence>
      ))}

      {captions.map((caption) => (
        <Sequence key={caption.text} from={caption.from} durationInFrames={caption.to - caption.from}>
          <CaptionBar text={caption.text} sub={caption.sub} frames={caption.to - caption.from} />
        </Sequence>
      ))}

      {cuts
        .filter((cut) => cut.rate > LABEL_SPEED_ABOVE)
        .map((cut) => (
          <Sequence key={`speed-${cut.startFrame}`} from={cut.startFrame} durationInFrames={cut.playFrames}>
            <SpeedBadge rate={cut.rate} />
          </Sequence>
        ))}

      <Sequence from={sceneStart('proof')}>
        <ProofCard />
      </Sequence>
    </AbsoluteFill>
  )
}
