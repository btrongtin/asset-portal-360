import { sleep as wait } from '@/shared/lib/async'

/** Bytes sent per chunk of a mock download. */
export const STREAM_CHUNK_BYTES = 65_536

export interface ThrottledStreamOptions {
  /** Size of the whole file. */
  size: number
  /** First byte to send (a Range request starts past 0). */
  start: number
  read(start: number, length: number): Uint8Array
  /** Read before every chunk, so a speed change applies mid-stream. */
  bytesPerSecond: () => number
  /** Checked before and after each chunk's wait; true errors the stream at the current byte. */
  isNetworkDown: () => boolean
  sleep?: (ms: number) => Promise<void>
  /** Bytes sent by this stream so far, after each chunk. */
  onBytes?: (sent: number) => void
}

/**
 * A file body that arrives at a simulated speed, one chunk at a time, and breaks
 * where it is when the simulated network drops (the client sees a read error at byte N).
 */
export function createThrottledStream(opts: ThrottledStreamOptions): ReadableStream<Uint8Array> {
  const { size, read, bytesPerSecond, isNetworkDown, sleep = wait, onBytes } = opts
  let offset = opts.start
  const lost = () => new Error('Simulated network loss')

  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        if (offset >= size) {
          controller.close()
          return
        }
        if (isNetworkDown()) {
          controller.error(lost())
          return
        }
        const length = Math.min(STREAM_CHUNK_BYTES, size - offset)
        await sleep((length / bytesPerSecond()) * 1000)
        if (isNetworkDown()) {
          controller.error(lost())
          return
        }
        controller.enqueue(read(offset, length))
        offset += length
        onBytes?.(offset - opts.start)
      },
    },
    // Pull only when the reader asks, so the pace and the byte count follow the client.
    { highWaterMark: 0 },
  )
}
