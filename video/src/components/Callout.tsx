import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion'
import { type Callout as CalloutData, currentZoom, placeLabel, type Zoom, zoomedBox } from '../edit/overlays.ts'
import { COLORS, FONTS } from '../theme.ts'
import { fadeInOut } from './fade.ts'

const FONT_SIZE = 26
const PAD_X = 20
const LABEL_HEIGHT = 52
const RING = 6

/** An outline around the element the take is about, with a label beside it; follows the zoom. */
export function Callout({ callout, zooms }: { callout: CalloutData; zooms: Zoom[] }) {
  const frame = useCurrentFrame()
  const { width, height } = useVideoConfig()
  const box = zoomedBox(callout.box, currentZoom(zooms, callout.from + frame, { width, height }))
  // Geist at 600 runs about 0.56em a character; the label only needs to fit, not to be exact.
  const label = { width: callout.text.length * FONT_SIZE * 0.56 + PAD_X * 2, height: LABEL_HEIGHT }
  const spot = placeLabel(box, label, { width, height })
  return (
    <AbsoluteFill style={{ opacity: fadeInOut(frame, callout.to - callout.from) }}>
      <div
        style={{
          position: 'absolute',
          transform: `translate(${box.x - RING}px, ${box.y - RING}px)`,
          width: box.width + RING * 2,
          height: box.height + RING * 2,
          border: `4px solid ${COLORS.board}`,
          borderRadius: 8,
        }}
      />
      <div
        style={{
          position: 'absolute',
          transform: `translate(${spot.x}px, ${spot.y}px)`,
          height: LABEL_HEIGHT,
          padding: `0 ${PAD_X}px`,
          display: 'flex',
          alignItems: 'center',
          whiteSpace: 'nowrap',
          borderRadius: 8,
          background: COLORS.board,
          color: COLORS.boardType,
          fontFamily: FONTS.body,
          fontSize: FONT_SIZE,
          fontWeight: 600,
        }}
      >
        {callout.text}
      </div>
    </AbsoluteFill>
  )
}
