import './fonts.ts'
import { Composition } from 'remotion'
import rawTimeline from '../public/timeline.json'
import { markAt, parseTimeline } from '../shared/timeline.ts'
import { DemoVideo, type DemoVideoProps } from './DemoVideo.tsx'
import { buildCuts } from './edit/cuts.ts'
import { calloutsFor, captionsFor, zoomsFor } from './edit/overlays.ts'

const timeline = parseTimeline(rawTimeline)
const cuts = buildCuts(timeline)
const viewer = markAt(timeline, 'hook-start').box
if (!viewer) throw new Error('Mark "hook-start" was recorded without the viewer box')

// Everything is worked out once from the take; the components only draw it.
const props: DemoVideoProps = {
  cuts,
  captions: captionsFor(timeline, cuts),
  callouts: calloutsFor(timeline, cuts),
  zooms: zoomsFor(timeline, cuts),
  viewer,
}

export function RemotionRoot() {
  return (
    <Composition
      id="DemoVideo"
      component={DemoVideo}
      width={1920}
      height={1080}
      fps={25}
      durationInFrames={750}
      defaultProps={props}
    />
  )
}
