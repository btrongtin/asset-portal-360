import type { ConnectivityMonitor } from '@/shared/connectivity/connectivity'
import { backoffDelay, sleep as wait } from '@/shared/lib/async'
import type { DownloadAction } from './download-reducer'
import { createBlobBuilder, DownloadStatusError, openDownload } from './downloader'

/** Automatic retries while online before the download pauses for "Resume download" (1 s, 2 s, 4 s). */
export const DOWNLOAD_MAX_RETRIES = 3

export interface DownloadManager {
  /** Downloads from byte 0. Ignored while a download is active. */
  start(): void
  /** Continues a paused download from the bytes held. Ignored while active. */
  resume(): void
  /** Aborts the transfer and any wait; nothing more is requested. */
  cancel(): void
  /** The whole file once completed, handed over once: the manager then lets go of it (RAM). */
  takeResult(): Blob | null
  /** A transfer, a retry wait or a wait for the network is in progress. */
  readonly active: boolean
}

export interface DownloadManagerOptions {
  url: string
  connectivity: ConnectivityMonitor
  dispatch: (action: DownloadAction) => void
  maxRetries?: number
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

/** Fails a download for good (the server said no); everything else is retried or resumed. */
function permanentFailure(error: unknown): string | null {
  if (!(error instanceof DownloadStatusError) || error.status >= 500) return null
  return error.status === 404 || error.status === 410
    ? 'This export is no longer available.'
    : "Couldn't download the file (server error)."
}

function waitForOnline(connectivity: ConnectivityMonitor, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (connectivity.isOnline()) return resolve()
    const done = () => {
      unsubscribe()
      signal.removeEventListener('abort', onAbort)
    }
    const onAbort = () => {
      done()
      reject(signal.reason)
    }
    const unsubscribe = connectivity.subscribe((online) => {
      if (!online) return
      done()
      resolve()
    })
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * One resumable download (demo-scope §2). Keeps the bytes received across attempts;
 * any error while reading counts as a lost connection: offline → wait for the network,
 * online → retry with backoff, then pause. A resume appends only when the server
 * continues the same file at the right byte, otherwise it starts over and says why.
 */
export function createDownloadManager(opts: DownloadManagerOptions): DownloadManager {
  const { url, connectivity, dispatch, maxRetries = DOWNLOAD_MAX_RETRIES, sleep = wait } = opts
  const bytes = createBlobBuilder()
  let etag: string | null = null
  let contentType: string | null = null
  let result: Blob | null = null
  let controller: AbortController | null = null

  async function run(signal: AbortSignal): Promise<void> {
    let retries = 0
    for (;;) {
      try {
        // Without an ETag a resume cannot be checked against the same file: start over.
        if (bytes.size > 0 && etag === null) {
          bytes.reset()
          dispatch({ type: 'restarted', reason: 'range-not-supported', total: null })
        }
        const from = bytes.size
        const opened = await openDownload({ url, from, etag, signal })
        // Closing a refused answer takes time: a Cancel meanwhile must have the last word.
        signal.throwIfAborted()
        if (opened.kind === 'restart') {
          bytes.reset()
          etag = null
          dispatch({ type: 'restarted', reason: opened.reason, total: opened.total })
          continue
        }
        if (from === 0) {
          etag = opened.etag
          contentType = opened.contentType
        }
        dispatch({ type: 'size-known', total: opened.total })
        await opened.readInto(bytes, (received) => {
          retries = 0
          dispatch({ type: 'progress', received })
        })
        // A body that ends early without an error is a lost connection too. One that runs
        // past Content-Length (a compressed transfer) ended cleanly: it is the file.
        if (opened.total !== null && bytes.size < opened.total) throw new Error('The download ended early')

        result = bytes.toBlob(contentType ?? undefined)
        bytes.reset()
        dispatch({ type: 'completed' })
        return
      } catch (error) {
        if (signal.aborted) return
        const failure = permanentFailure(error)
        if (failure !== null) {
          bytes.reset()
          dispatch({ type: 'failed', error: failure })
          return
        }
        if (!connectivity.isOnline()) {
          dispatch({ type: 'interrupted', online: false })
          await waitForOnline(connectivity, signal)
          retries = 0
          dispatch({ type: 'resumed' })
          continue
        }
        retries++
        dispatch({ type: 'interrupted', online: true })
        if (retries > maxRetries) {
          dispatch({ type: 'paused' })
          return
        }
        dispatch({ type: 'retry-scheduled', attempt: retries })
        await sleep(backoffDelay(retries), signal)
        dispatch({ type: 'resumed' })
      }
    }
  }

  function launch() {
    const own = new AbortController()
    controller = own
    run(own.signal)
      // Only an abort (cancel) can reject here: it already reported 'cancelled'.
      .catch(() => {})
      .finally(() => {
        if (controller === own) controller = null
      })
  }

  return {
    start() {
      if (controller) return
      bytes.reset()
      etag = null
      result = null
      dispatch({ type: 'started', total: null })
      launch()
    },
    resume() {
      if (controller) return
      dispatch({ type: 'resumed' })
      launch()
    },
    cancel() {
      controller?.abort()
      controller = null
      bytes.reset()
      result = null
      dispatch({ type: 'cancelled' })
    },
    takeResult() {
      const file = result
      result = null
      return file
    },
    get active() {
      return controller !== null
    },
  }
}
