import type { ReactNode } from 'react'
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion'
import { currentZoom, type Zoom } from '../edit/overlays.ts'

export function ZoomLayer({ zooms, children }: { zooms: Zoom[]; children: ReactNode }) {
  const frame = useCurrentFrame()
  const { width, height } = useVideoConfig()
  const { scale, translateX, translateY } = currentZoom(zooms, frame, { width, height })
  return (
    <AbsoluteFill
      style={{ transformOrigin: '0 0', transform: `translate(${translateX}px, ${translateY}px) scale(${scale})` }}
    >
      {children}
    </AbsoluteFill>
  )
}
