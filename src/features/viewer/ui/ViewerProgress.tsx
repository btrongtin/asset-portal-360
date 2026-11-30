import { Button } from '@/components/ui/button'

interface ViewerProgressProps {
  loaded: number
  failed: number
  total: number
  /** Starts loading the frames again after every one of them failed. */
  onRetry: () => void
}

/**
 * Frames loaded so far, from the frame store. Hidden once every frame has loaded or
 * been skipped (the viewer shows the nearest loaded frame for skipped ones); if none
 * could be loaded, says so instead of leaving an empty stage.
 */
export function ViewerProgress({ loaded, failed, total, onRetry }: ViewerProgressProps) {
  if (total > 0 && loaded === 0 && failed === total) {
    return (
      <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="max-w-[32ch] text-ink-2">Couldn't load the images. Check your connection and try again.</p>
        <Button variant="outline" onClick={onRetry}>
          Retry
        </Button>
      </div>
    )
  }
  if (total === 0 || loaded + failed >= total) return null
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col gap-2 p-3">
      <p className="self-start rounded-input bg-paper/85 px-2 py-0.5 text-xs text-ink-2 tabular-nums">
        Loading {loaded}/{total}
      </p>
      <div
        role="progressbar"
        aria-label="Loading frames"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={loaded}
        className="h-1 overflow-hidden rounded-pill bg-rule"
      >
        <div
          className="h-full origin-left bg-signal-strong transition-transform duration-(--dur-short) ease-(--ease-out) motion-reduce:transition-none"
          style={{ transform: `scaleX(${loaded / total})` }}
        />
      </div>
    </div>
  )
}
