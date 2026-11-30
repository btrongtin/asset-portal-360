interface ViewerProgressProps {
  loaded: number
  failed: number
  total: number
}

/** Frames loaded so far, from the frame store; hidden once every frame has loaded or been skipped. */
export function ViewerProgress({ loaded, failed, total }: ViewerProgressProps) {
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
