import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion'
import { COLORS, FONTS } from '../theme.ts'
import { fadeInOut } from './fade.ts'

/**
 * The caption, low and centred. 1100px wide at most so it clears the progress tray (bottom right)
 * and the Demo controls panel (bottom left) of the take.
 */
export function CaptionBar({ text, sub, frames }: { text: string; sub?: string; frames: number }) {
  const frame = useCurrentFrame()
  const lift = interpolate(frame, [0, 6], [12, 0], { extrapolateRight: 'clamp' })
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 48 }}>
      <div
        style={{
          maxWidth: 1100,
          padding: '18px 28px',
          borderRadius: 8,
          background: `color-mix(in oklch, ${COLORS.ink} 92%, transparent)`,
          color: COLORS.paper,
          fontFamily: FONTS.body,
          textAlign: 'center',
          opacity: fadeInOut(frame, frames),
          transform: `translateY(${lift}px)`,
        }}
      >
        <div style={{ fontSize: 42, fontWeight: 600, lineHeight: 1.2, letterSpacing: '-0.01em' }}>{text}</div>
        {sub && (
          <div
            style={{
              fontSize: 28,
              lineHeight: 1.3,
              marginTop: 8,
              color: `color-mix(in oklch, ${COLORS.paper} 82%, transparent)`,
            }}
          >
            {sub}
          </div>
        )}
      </div>
    </AbsoluteFill>
  )
}
