// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { useMediaQuery } from './use-media-query'

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubMatchMedia(initial: boolean) {
  let matches = initial
  const listeners = new Set<() => void>()
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      get matches() {
        return matches
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    })),
  )
  return {
    set(next: boolean) {
      matches = next
      for (const listener of listeners) listener()
    },
    listeners,
  }
}

test('reports whether the query matches and follows changes', () => {
  const media = stubMatchMedia(false)
  const { result, unmount } = renderHook(() => useMediaQuery('(min-width: 768px)'))
  expect(result.current).toBe(false)

  act(() => media.set(true))
  expect(result.current).toBe(true)

  unmount()
  expect(media.listeners.size).toBe(0)
})

test('is false where matchMedia does not exist', () => {
  vi.stubGlobal('matchMedia', undefined)
  const { result } = renderHook(() => useMediaQuery('(min-width: 768px)'))
  expect(result.current).toBe(false)
})
