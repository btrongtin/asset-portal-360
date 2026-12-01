import { classifyResumeResponse, parseContentRange, type RestartReason, resumeHeaders } from './range'

/** Received chunks are folded into one Blob every 8 MB instead of piling up as small arrays. */
export const BLOB_COMPACT_BYTES = 8 * 1024 * 1024

/** The bytes of a download, kept across attempts so a resume can append to them. */
export interface BlobBuilder {
  readonly size: number
  /** Bytes still held as chunks, not yet folded into the Blob. */
  readonly pendingBytes: number
  append(chunk: Uint8Array<ArrayBuffer>): void
  toBlob(type?: string): Blob
  reset(): void
}

export function createBlobBuilder(): BlobBuilder {
  let blob = new Blob([])
  let chunks: Uint8Array<ArrayBuffer>[] = []
  let pendingBytes = 0

  const compact = () => {
    if (chunks.length === 0) return
    blob = new Blob([blob, ...chunks])
    chunks = []
    pendingBytes = 0
  }

  return {
    get size() {
      return blob.size + pendingBytes
    },
    get pendingBytes() {
      return pendingBytes
    },
    append(chunk) {
      chunks.push(chunk)
      pendingBytes += chunk.length
      if (pendingBytes >= BLOB_COMPACT_BYTES) compact()
    },
    toBlob(type) {
      compact()
      return type ? new Blob([blob], { type }) : blob
    },
    reset() {
      blob = new Blob([])
      chunks = []
      pendingBytes = 0
    },
  }
}

/** The file endpoint answered with an error status (a network failure rejects instead). */
export class DownloadStatusError extends Error {
  readonly status: number

  constructor(status: number) {
    super(`The download answered ${status}`)
    this.name = 'DownloadStatusError'
    this.status = status
  }
}

export type OpenedDownload =
  /** The bytes held so far cannot be continued: start again from byte 0. */
  | { kind: 'restart'; reason: RestartReason; total: number | null }
  | {
      kind: 'stream'
      /** Size of the whole file; null without Content-Length / Content-Range. */
      total: number | null
      etag: string | null
      contentType: string | null
      /** Appends the body to `into`, reporting the bytes held after each chunk. Rejects on any read error. */
      readInto(into: BlobBuilder, onProgress: (received: number) => void): Promise<void>
    }

function wholeSize(response: Response, from: number): number | null {
  const range = parseContentRange(response.headers.get('Content-Range'))
  if (range) return range.total
  const length = response.headers.get('Content-Length')
  return length === null ? null : from + Number(length)
}

/**
 * One request for the export file. From byte 0 it asks for the whole file; past
 * byte 0 it asks for the rest of the same version (`Range` + `If-Range`) and only
 * streams the answer when it continues exactly where `into` stops.
 */
export async function openDownload(opts: {
  url: string
  from: number
  etag: string | null
  signal: AbortSignal
}): Promise<OpenedDownload> {
  const { url, from, etag, signal } = opts
  const resuming = from > 0 && etag !== null
  const response = await fetch(url, { signal, headers: resuming ? resumeHeaders(from, etag) : {} })

  // What we hold no longer fits the file (it shrank or changed).
  if (resuming && response.status === 416) {
    await response.body?.cancel()
    return { kind: 'restart', reason: 'file-changed', total: null }
  }
  if (!response.ok) {
    await response.body?.cancel()
    throw new DownloadStatusError(response.status)
  }

  const responseEtag = response.headers.get('ETag')
  if (resuming) {
    const decision = classifyResumeResponse(
      { status: response.status, contentRange: response.headers.get('Content-Range'), etag: responseEtag },
      { from, etag },
    )
    if (decision.kind === 'restart') {
      await response.body?.cancel()
      return { kind: 'restart', reason: decision.reason, total: null }
    }
  }

  return {
    kind: 'stream',
    total: wholeSize(response, resuming ? from : 0),
    etag: responseEtag,
    contentType: response.headers.get('Content-Type'),
    async readInto(into, onProgress) {
      if (!response.body) return
      const reader = response.body.getReader()
      // A body built in JS (the in-page mock) does not stop when fetch is aborted: stop it here.
      const stop = () => void reader.cancel(signal.reason).catch(() => {})
      signal.addEventListener('abort', stop, { once: true })
      try {
        for (;;) {
          const { done, value } = await reader.read()
          signal.throwIfAborted()
          if (done) return
          into.append(value)
          onProgress(into.size)
        }
      } finally {
        signal.removeEventListener('abort', stop)
      }
    },
  }
}
