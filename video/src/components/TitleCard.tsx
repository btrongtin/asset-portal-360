import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import type { Box } from '../../shared/timeline.ts'
import { currentZoom, type Zoom, zoomedBox } from '../edit/overlays.ts'
import { COLORS, FONTS } from '../theme.ts'
import { fadeInOut } from './fade.ts'

/** The opening: the sofa turning, the rest of the page dimmed, the product's name under it. */
export function TitleCard({ viewer, zooms, frames }: { viewer: Box; zooms: Zoom[]; frames: number }) {
  const frame = useCurrentFrame()
  const { fps, width, height } = useVideoConfig()
  const stage = zoomedBox(viewer, currentZoom(zooms, frame, { width, height }))
  const rise = (delay: number) => spring({ frame: frame - delay, fps, config: { damping: 200 } })
  const line = (delay: number) => ({
    opacity: rise(delay),
    transform: `translateY(${interpolate(rise(delay), [0, 1], [16, 0])}px)`,
  })
  return (
    <AbsoluteFill style={{ opacity: fadeInOut(frame, frames, 8) }}>
      {/* A frame-sized shadow around the stage dims everything but the product. */}
      <div
        style={{
          position: 'absolute',
          transform: `translate(${stage.x}px, ${stage.y}px)`,
          width: stage.width,
          height: stage.height,
          borderRadius: 8,
          boxShadow: `0 0 0 3000px color-mix(in oklch, ${COLORS.paper} 82%, transparent)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          transform: `translate(${stage.x}px, ${stage.y + stage.height + 36}px)`,
          fontFamily: FONTS.body,
          color: COLORS.ink,
        }}
      >
        <div style={{ fontSize: 64, fontWeight: 600, letterSpacing: '-0.025em', lineHeight: 1.1, ...line(0) }}>
          Lumenfold Portal
        </div>
        <div style={{ fontSize: 34, lineHeight: 1.3, marginTop: 10, color: COLORS.ink2, ...line(6) }}>
          360° viewer &amp; large-file export
        </div>
      </div>
    </AbsoluteFill>
  )
}
