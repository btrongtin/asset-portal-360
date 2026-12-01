import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion'
import { AUTHOR, LINKS, STATS } from '../proof/stats.ts'
import { COLORS, FONTS } from '../theme.ts'

const bare = (url: string) => url.replace(/^https:\/\//, '').replace(/\/$/, '')

const TILES = [
  { figure: String(STATS.unitTests), label: 'unit tests' },
  { figure: String(STATS.e2eTests), label: 'end-to-end tests, on desktop Chrome and iPhone WebKit' },
  {
    figure: String(STATS.lighthouse.performance),
    label: `Lighthouse performance on mobile; accessibility ${STATS.lighthouse.accessibility}, best practices ${STATS.lighthouse.bestPractices}`,
  },
]

/** The close: what backs the demo up, and where to try it. Every figure comes from the README. */
export function ProofCard() {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const rise = (delay: number) => spring({ frame: frame - delay, fps, config: { damping: 200 } })
  const enter = (delay: number) => ({
    opacity: rise(delay),
    transform: `translateY(${interpolate(rise(delay), [0, 1], [24, 0])}px)`,
  })
  return (
    <AbsoluteFill
      style={{
        background: COLORS.paper,
        fontFamily: FONTS.body,
        color: COLORS.ink,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: interpolate(frame, [0, 8], [0, 1], { extrapolateRight: 'clamp' }),
      }}
    >
      <div style={{ width: 1280, display: 'flex', flexDirection: 'column', gap: 72 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 24 }}>
          {TILES.map((tile, i) => (
            <div
              key={tile.label}
              style={{
                padding: '36px 32px',
                borderRadius: 8,
                background: COLORS.cotton,
                border: `1px solid ${COLORS.rule}`,
                ...enter(6 + i * 8),
              }}
            >
              <div style={{ fontFamily: FONTS.figure, fontSize: 88, fontWeight: 600, lineHeight: 1, color: COLORS.board }}>
                {tile.figure}
              </div>
              <div style={{ fontSize: 26, lineHeight: 1.35, marginTop: 16, color: COLORS.ink2 }}>{tile.label}</div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 28, ...enter(34) }}>
          {[
            { label: 'Try it', url: LINKS.demo },
            { label: 'Source', url: LINKS.repo },
          ].map(({ label, url }) => (
            <div key={label} style={{ display: 'flex', alignItems: 'baseline', gap: 24 }}>
              <div style={{ width: 160, fontSize: 26, color: COLORS.ink3 }}>{label}</div>
              <div style={{ fontSize: 44, fontWeight: 600, letterSpacing: '-0.01em', whiteSpace: 'nowrap' }}>
                {bare(url)}
              </div>
            </div>
          ))}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 24 }}>
            <div style={{ width: 160, fontSize: 26, color: COLORS.ink3 }}>Created by</div>
            <div style={{ fontSize: 30, color: COLORS.ink2 }}>{AUTHOR}</div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  )
}
