import { describe, expect, test } from 'vitest'
import { createThrottledStream, STREAM_CHUNK_BYTES } from './byte-stream'

/** Byte i of the fake file is i % 251, so any slice can be checked. */
function read(start: number, length: number): Uint8Array {
  return Uint8Array.from({ length }, (_, i) => (start + i) % 251)
}

function recordingSleep() {
  const waits: number[] = []
  return { waits, sleep: (ms: number) => (waits.push(ms), Promise.resolve()) }
}

async function readAll(stream: ReadableStream<Uint8Array>): Promise<{ bytes: Uint8Array; error: unknown }> {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let error: unknown = null
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
    }
  } catch (caught) {
    error = caught
  }
  const bytes = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return { bytes, error }
}

const SIZE = 5 * STREAM_CHUNK_BYTES + 1234

describe('createThrottledStream', () => {
  test('streams exactly the requested byte range', async () => {
    const { sleep } = recordingSleep()
    const stream = createThrottledStream({
      size: SIZE,
      start: 1000,
      read,
      bytesPerSecond: () => 1_000_000,
      isNetworkDown: () => false,
      sleep,
    })
    const { bytes, error } = await readAll(stream)
    expect(error).toBeNull()
    expect(bytes).toEqual(read(1000, SIZE - 1000))
  })

  test('paces chunks by bytesPerSecond', async () => {
    const { waits, sleep } = recordingSleep()
    const bps = 500_000
    await readAll(createThrottledStream({ size: SIZE, start: 0, read, bytesPerSecond: () => bps, isNetworkDown: () => false, sleep }))
    const total = waits.reduce((sum, ms) => sum + ms, 0)
    const expected = (SIZE / bps) * 1000
    expect(Math.abs(total - expected)).toBeLessThanOrEqual((STREAM_CHUNK_BYTES / bps) * 1000)
    expect(waits).toHaveLength(6)
  })

  test('picks up a speed change mid-stream', async () => {
    const { waits, sleep } = recordingSleep()
    let bps = 500_000
    const stream = createThrottledStream({
      size: SIZE,
      start: 0,
      read,
      bytesPerSecond: () => bps,
      isNetworkDown: () => false,
      sleep,
      onBytes: (sent) => {
        if (sent >= 2 * STREAM_CHUNK_BYTES) bps = 10_000_000
      },
    })
    await readAll(stream)
    expect(waits[0]).toBeCloseTo((STREAM_CHUNK_BYTES / 500_000) * 1000)
    expect(waits[2]).toBeCloseTo((STREAM_CHUNK_BYTES / 10_000_000) * 1000)
  })

  test('errors at the current byte when the network drops', async () => {
    const { sleep } = recordingSleep()
    let sent = 0
    const stream = createThrottledStream({
      size: SIZE,
      start: 0,
      read,
      bytesPerSecond: () => 1_000_000,
      isNetworkDown: () => sent >= 3 * STREAM_CHUNK_BYTES,
      sleep,
      onBytes: (total) => {
        sent = total
      },
    })
    const { bytes, error } = await readAll(stream)
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('Simulated network loss')
    expect(bytes.length).toBe(3 * STREAM_CHUNK_BYTES)
    expect(bytes).toEqual(read(0, 3 * STREAM_CHUNK_BYTES))
  })

  test('a drop during the wait for a chunk sends nothing more', async () => {
    let down = false
    let sent = 0
    const stream = createThrottledStream({
      size: SIZE,
      start: 0,
      read,
      bytesPerSecond: () => 1_000_000,
      isNetworkDown: () => down,
      // The network drops while the second chunk is being "transferred".
      sleep: () => {
        if (sent === STREAM_CHUNK_BYTES) down = true
        return Promise.resolve()
      },
      onBytes: (total) => {
        sent = total
      },
    })
    const { bytes, error } = await readAll(stream)
    expect(error).toBeInstanceOf(Error)
    expect(bytes.length).toBe(STREAM_CHUNK_BYTES)
  })

  test('reports the bytes sent so far after each chunk', async () => {
    const { sleep } = recordingSleep()
    const reports: number[] = []
    await readAll(
      createThrottledStream({
        size: 2 * STREAM_CHUNK_BYTES + 10,
        start: 0,
        read,
        bytesPerSecond: () => 1_000_000,
        isNetworkDown: () => false,
        sleep,
        onBytes: (sent) => reports.push(sent),
      }),
    )
    expect(reports).toEqual([STREAM_CHUNK_BYTES, 2 * STREAM_CHUNK_BYTES, 2 * STREAM_CHUNK_BYTES + 10])
  })
})
