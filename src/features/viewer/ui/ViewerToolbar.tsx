import { ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { MAX_ZOOM } from '../core/zoom'

interface ViewerToolbarProps {
  /** Current zoom from the controller: disables the button that has nothing left to do. */
  scale: number
  onZoomIn: () => void
  onZoomOut: () => void
}

/** Zoom buttons floating in the stage's top-right corner, clear of the loading bar at the bottom. */
export function ViewerToolbar({ scale, onZoomIn, onZoomOut }: ViewerToolbarProps) {
  return (
    <div role="group" aria-label="Zoom" className="absolute top-3 right-3 z-(--z-raised) flex flex-col gap-2">
      <Button variant="outline" size="icon" aria-label="Zoom in" disabled={scale >= MAX_ZOOM} onClick={onZoomIn}>
        <ZoomIn aria-hidden="true" className="size-5" />
      </Button>
      <Button variant="outline" size="icon" aria-label="Zoom out" disabled={scale <= 1} onClick={onZoomOut}>
        <ZoomOut aria-hidden="true" className="size-5" />
      </Button>
    </div>
  )
}
