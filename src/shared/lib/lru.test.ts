import { describe, expect, test, vi } from 'vitest'
import { createLruCache } from './lru'

describe('createLruCache', () => {
  test('evicts the least recently used entry', () => {
    const onEvict = vi.fn()
    const cache = createLruCache<string, number>(2, onEvict)
    cache.set('a', 1)
    cache.set('b', 2)
    cache.get('a')

    cache.set('c', 3)

    expect(onEvict).toHaveBeenCalledTimes(1)
    expect(onEvict).toHaveBeenCalledWith('b', 2)
    expect(cache.has('b')).toBe(false)
    expect(cache.get('a')).toBe(1)
    expect(cache.get('c')).toBe(3)
    expect(cache.size).toBe(2)
  })

  test('clear() hands every entry to onEvict', () => {
    const onEvict = vi.fn()
    const cache = createLruCache<string, number>(2, onEvict)
    cache.set('a', 1)
    cache.set('b', 2)
    cache.get('a')
    cache.set('c', 3)
    onEvict.mockClear()

    cache.clear()

    expect(onEvict.mock.calls).toEqual(expect.arrayContaining([['a', 1], ['c', 3]]))
    expect(onEvict).toHaveBeenCalledTimes(2)
    expect(cache.size).toBe(0)
  })

  test('replacing a key evicts the old value but keeps the entry', () => {
    const onEvict = vi.fn()
    const cache = createLruCache<string, number>(2, onEvict)
    cache.set('a', 1)
    cache.set('a', 10)

    expect(onEvict).toHaveBeenCalledWith('a', 1)
    expect(cache.get('a')).toBe(10)
    expect(cache.size).toBe(1)
  })

  test('setting the same value again does not evict it', () => {
    const onEvict = vi.fn()
    const cache = createLruCache<string, object>(2, onEvict)
    const value = {}
    cache.set('a', value)
    cache.set('a', value)

    expect(onEvict).not.toHaveBeenCalled()
  })
})
