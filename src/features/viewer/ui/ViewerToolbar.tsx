import { ZoomIn, ZoomOut } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { MAX_ZOOM } from '../core/zoom'

interface ViewerToolbarProps {
  /** Current zoom from the controller: marks the button that has nothing left to do. */
  scale: number
  onZoomIn: () => void
  onZoomOut: () => void
}

interface ZoomButtonProps {
  label: string
  unavailable: boolean
  onPress: () => void
  children: ReactNode
}

/**
 * aria-disabled instead of disabled: a keyboard user who zooms out to 1× keeps focus on
 * the button (a disabled button would drop it to <body>), and the press is ignored.
 */
function ZoomButton({ label, unavailable, onPress, children }: ZoomButtonProps) {
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label={label}
      aria-disabled={unavailable}
      onClick={() => {
        if (!unavailable) onPress()
      }}
      className="aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:translate-y-0 aria-disabled:hover:shadow-stock aria-disabled:active:translate-y-0"
    >
      {children}
    </Button>
  )
}

/** Zoom buttons floating in the stage's top-right corner, clear of the loading bar at the bottom. */
export function ViewerToolbar({ scale, onZoomIn, onZoomOut }: ViewerToolbarProps) {
  return (
    <div role="group" aria-label="Zoom" className="absolute top-3 right-3 z-(--z-raised) flex flex-col gap-2">
      <ZoomButton label="Zoom in" unavailable={scale >= MAX_ZOOM} onPress={onZoomIn}>
        <ZoomIn aria-hidden="true" className="size-5" />
      </ZoomButton>
      <ZoomButton label="Zoom out" unavailable={scale <= 1} onPress={onZoomOut}>
        <ZoomOut aria-hidden="true" className="size-5" />
      </ZoomButton>
    </div>
  )
}
