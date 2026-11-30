import { afterEach, describe, expect, test, vi } from 'vitest'
import { backoffDelay, isAbortError, runWithConcurrency, sleep } from './async'

afterEach(() => {
  vi.useRealTimers()
})

describe('backoffDelay', () => {
  test('doubles from the base delay and stops at the maximum', () => {
    expect(backoffDelay(1)).toBe(1000)
    expect(backoffDelay(2)).toBe(2000)
    expect(backoffDelay(3)).toBe(4000)
    expect(backoffDelay(10)).toBe(8000)
  })
})

describe('sleep', () => {
  test('resolves after the delay', async () => {
    vi.useFakeTimers()
    const done = vi.fn()
    void sleep(500).then(done)
    await vi.advanceTimersByTimeAsync(499)
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(done).toHaveBeenCalled()
  })

  test('rejects with an abort error when the signal aborts', async () => {
    const controller = new AbortController()
    const slept = sleep(10_000, controller.signal)
    controller.abort()
    await expect(slept).rejects.toSatisfy(isAbortError)
  })
})

describe('isAbortError', () => {
  test('recognises abort errors only', () => {
    expect(isAbortError(new DOMException('stop', 'AbortError'))).toBe(true)
    expect(isAbortError(new Error('network'))).toBe(false)
    expect(isAbortError('AbortError')).toBe(false)
  })
})

describe('runWithConcurrency', () => {
  test('runs items in order with at most `limit` in flight', async () => {
    let inFlight = 0
    let maxInFlight = 0
    const started: number[] = []
    await runWithConcurrency([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
      started.push(item)
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await sleep(1)
      inFlight--
    }, new AbortController().signal)

    expect(started).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(maxInFlight).toBe(3)
  })

  test('stops starting new items once aborted', async () => {
    const controller = new AbortController()
    const started: number[] = []
    const run = runWithConcurrency([1, 2, 3, 4], 1, async (item) => {
      started.push(item)
      if (item === 2) controller.abort()
      await sleep(1)
    }, controller.signal)

    await expect(run).rejects.toSatisfy(isAbortError)
    expect(started).toEqual([1, 2])
  })
})
