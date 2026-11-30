import { backoffDelay, runWithConcurrency, sleep } from '@/shared/lib/async'

export const PRELOAD_CONCURRENCY = 6
export const FRAME_RETRIES = 2
/** First retry waits this long, the next one twice as long, so a brief drop in signal can pass. */
export const FRAME_RETRY_BASE_MS = 500

export type FetchBitmap = (url: string, signal: AbortSignal) => Promise<ImageBitmap>

/** Fetches and decodes a frame off the main thread's paint path. */
export const defaultFetchBitmap: FetchBitmap = async (url, signal) => {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Frame request failed (${response.status}): ${url}`)
  return createImageBitmap(await response.blob())
}

export interface FrameStoreOptions {
  urls: string[]
  fetchBitmap?: FetchBitmap
  concurrency?: number
  /** Extra attempts after the first failure before a frame is skipped. */
  retries?: number
  onChange?: (loaded: number, total: number) => void
}

export interface FrameStore {
  /** Loads frames in `order`. Only the first call starts loading; later calls are ignored. */
  start(order: number[]): void
  get(index: number): ImageBitmap | undefined
  isLoaded(index: number): boolean
  readonly loaded: number
  /** Frames that still failed after every retry; the viewer shows the nearest loaded frame instead. */
  readonly failed: number
  readonly total: number
  /** Aborts pending fetches and closes every bitmap, including ones that arrive later. */
  dispose(): void
}

export function createFrameStore({
  urls,
  fetchBitmap = defaultFetchBitmap,
  concurrency = PRELOAD_CONCURRENCY,
  retries = FRAME_RETRIES,
  onChange,
}: FrameStoreOptions): FrameStore {
  const bitmaps = new Map<number, ImageBitmap>()
  const controller = new AbortController()
  const { signal } = controller
  let failed = 0
  let started = false

  const notify = () => onChange?.(bitmaps.size, urls.length)

  async function load(index: number): Promise<void> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        if (attempt > 0) await sleep(backoffDelay(attempt, FRAME_RETRY_BASE_MS), signal)
        const bitmap = await fetchBitmap(urls[index], signal)
        if (signal.aborted) {
          bitmap.close()
          return
        }
        bitmaps.set(index, bitmap)
        notify()
        return
      } catch {
        if (signal.aborted) return
      }
    }
    failed++
    notify()
  }

  return {
    start(order) {
      if (started) return
      started = true
      // load() never throws, so the run only rejects when dispose() aborts it.
      runWithConcurrency(order, concurrency, load, signal).catch(() => {})
    },
    get: (index) => bitmaps.get(index),
    isLoaded: (index) => bitmaps.has(index),
    get loaded() {
      return bitmaps.size
    },
    get failed() {
      return failed
    },
    total: urls.length,
    dispose() {
      controller.abort()
      for (const bitmap of bitmaps.values()) bitmap.close()
      bitmaps.clear()
    },
  }
}
