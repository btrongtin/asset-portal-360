import { describe, expect, test, vi } from 'vitest'
import { sleep } from '@/shared/lib/async'
import { createFrameStore, defaultFetchBitmap, type FetchBitmap } from './frame-store'
import { buildPreloadOrder } from './preload-order'

const URLS = Array.from({ length: 72 }, (_, i) => `/frames/${i}.webp`)

function fakeBitmap(): ImageBitmap {
  return { close: vi.fn() } as unknown as ImageBitmap
}

/** Resolves once `loaded + failed` reaches `total` (retries back off for up to 1.5 s). */
function settled(store: { loaded: number; failed: number; total: number }): Promise<void> {
  return vi.waitFor(
    () => {
      if (store.loaded + store.failed < store.total) throw new Error('still loading')
    },
    { timeout: 5000 },
  )
}

describe('createFrameStore', () => {
  test('never runs more than 6 fetches at once', async () => {
    let inFlight = 0
    let maxInFlight = 0
    const fetchBitmap: FetchBitmap = async () => {
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await sleep(1)
      inFlight--
      return fakeBitmap()
    }
    const store = createFrameStore({ urls: URLS, fetchBitmap })
    store.start(buildPreloadOrder(72))
    await settled(store)

    expect(maxInFlight).toBe(6)
    expect(store.loaded).toBe(72)
  })

  test('starts fetches in preload order', async () => {
    const requested: string[] = []
    const fetchBitmap: FetchBitmap = async (url) => {
      requested.push(url)
      return fakeBitmap()
    }
    const order = buildPreloadOrder(72)
    const store = createFrameStore({ urls: URLS, fetchBitmap })
    store.start(order)
    await settled(store)

    expect(requested).toEqual(order.map((i) => URLS[i]))
  })

  test('retries a failing frame twice then skips it', async () => {
    const calls = new Map<string, number>()
    const fetchBitmap: FetchBitmap = async (url) => {
      calls.set(url, (calls.get(url) ?? 0) + 1)
      if (url === URLS[5]) throw new Error('500')
      return fakeBitmap()
    }
    const store = createFrameStore({ urls: URLS, fetchBitmap })
    store.start(buildPreloadOrder(72))
    await settled(store)

    expect(calls.get(URLS[5])).toBe(3)
    expect(store.isLoaded(5)).toBe(false)
    expect(store.get(5)).toBeUndefined()
    expect(store.failed).toBe(1)
    expect(store.loaded).toBe(71)
  })

  test('waits before each retry so a short network drop does not use them all up', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      const fetchBitmap: FetchBitmap = async () => {
        calls++
        throw new Error('offline')
      }
      const store = createFrameStore({ urls: URLS.slice(0, 1), fetchBitmap })
      store.start([0])

      await vi.advanceTimersByTimeAsync(0)
      expect(calls).toBe(1)
      await vi.advanceTimersByTimeAsync(499)
      expect(calls).toBe(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(calls).toBe(2)
      await vi.advanceTimersByTimeAsync(1000)
      expect(calls).toBe(3)
      expect(store.failed).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  test('dispose during a retry wait stops the retries', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      const fetchBitmap: FetchBitmap = async () => {
        calls++
        throw new Error('offline')
      }
      const store = createFrameStore({ urls: URLS.slice(0, 1), fetchBitmap })
      store.start([0])
      await vi.advanceTimersByTimeAsync(0)

      store.dispose()
      await vi.advanceTimersByTimeAsync(5000)

      expect(calls).toBe(1)
      expect(store.failed).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  test('a frame that fails once is loaded on retry', async () => {
    let failedOnce = false
    const fetchBitmap: FetchBitmap = async (url) => {
      if (url === URLS[3] && !failedOnce) {
        failedOnce = true
        throw new Error('500')
      }
      return fakeBitmap()
    }
    const store = createFrameStore({ urls: URLS, fetchBitmap })
    store.start(buildPreloadOrder(72))
    await settled(store)

    expect(store.isLoaded(3)).toBe(true)
    expect(store.failed).toBe(0)
  })

  test('reports progress through onChange', async () => {
    const onChange = vi.fn()
    const store = createFrameStore({ urls: URLS, fetchBitmap: async () => fakeBitmap(), onChange })
    store.start(buildPreloadOrder(72))
    await settled(store)

    expect(onChange).toHaveBeenCalledTimes(72)
    expect(onChange).toHaveBeenLastCalledWith(72, 72)
  })

  test('a second start() is ignored, so frames are fetched once', async () => {
    const fetchBitmap = vi.fn<FetchBitmap>(async () => {
      await sleep(1)
      return fakeBitmap()
    })
    const store = createFrameStore({ urls: URLS, fetchBitmap })
    store.start(buildPreloadOrder(72))
    store.start(buildPreloadOrder(72, 36))
    await settled(store)

    expect(fetchBitmap).toHaveBeenCalledTimes(72)
  })

  test('dispose aborts in-flight fetches and closes bitmaps', async () => {
    const signals: AbortSignal[] = []
    const pending: Array<(bitmap: ImageBitmap) => void> = []
    const bitmaps: ImageBitmap[] = []
    const fetchBitmap: FetchBitmap = (_url, signal) => {
      signals.push(signal)
      return new Promise((resolve) => pending.push(resolve))
    }
    const store = createFrameStore({ urls: URLS, fetchBitmap })
    store.start(buildPreloadOrder(72))

    // Two frames finish before dispose, one in-flight fetch resolves after it.
    for (const resolve of pending.splice(0, 2)) {
      const bitmap = fakeBitmap()
      bitmaps.push(bitmap)
      resolve(bitmap)
    }
    await vi.waitFor(() => expect(store.loaded).toBe(2))

    store.dispose()
    const late = fakeBitmap()
    pending[0](late)
    await sleep(0)

    expect(signals.every((signal) => signal.aborted)).toBe(true)
    for (const bitmap of bitmaps) expect(bitmap.close).toHaveBeenCalled()
    expect(late.close).toHaveBeenCalled()
    expect(store.get(0)).toBeUndefined()
  })
})

describe('defaultFetchBitmap', () => {
  test('decodes the frame the server sent', async () => {
    const decoded = fakeBitmap()
    const decode = vi.fn().mockResolvedValue(decoded)
    vi.stubGlobal('createImageBitmap', decode)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(new Uint8Array([1, 2, 3])))

    await expect(defaultFetchBitmap('/frames/0.webp', new AbortController().signal)).resolves.toBe(decoded)
    expect((decode.mock.calls[0][0] as Blob).size).toBe(3)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  test('an error answer fails the frame, so it is retried rather than decoded', async () => {
    const decode = vi.fn()
    vi.stubGlobal('createImageBitmap', decode)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<h1>Server error</h1>', { status: 500 }))

    await expect(defaultFetchBitmap('/frames/9.webp', new AbortController().signal)).rejects.toThrow(/500/)
    expect(decode).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
})
