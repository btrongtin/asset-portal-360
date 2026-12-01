import { AbsoluteFill } from 'remotion'
import { COLORS, FONTS } from '../theme.ts'

/** Says when the take plays faster than it happened. */
export function SpeedBadge({ rate }: { rate: number }) {
  return (
    <AbsoluteFill style={{ alignItems: 'flex-end', padding: 32 }}>
      <div
        style={{
          padding: '8px 16px',
          borderRadius: 8,
          background: COLORS.ink,
          color: COLORS.paper,
          fontFamily: FONTS.figure,
          fontSize: 28,
          fontWeight: 600,
        }}
      >
        {`${rate.toFixed(1).replace(/\.0$/, '')}×`}
      </div>
    </AbsoluteFill>
  )
}
