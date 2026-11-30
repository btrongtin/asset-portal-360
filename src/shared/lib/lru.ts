export interface LruCache<K, V> {
  /** Returns the value and marks it as most recently used. */
  get(key: K): V | undefined
  set(key: K, value: V): void
  has(key: K): boolean
  /** Removes every entry, handing each to `onEvict`. */
  clear(): void
  readonly size: number
}

/**
 * Keeps at most `capacity` entries, dropping the least recently used one first.
 * `onEvict` sees every value that leaves the cache (eviction, replacement, clear), so
 * it can release resources such as `ImageBitmap.close()`.
 */
export function createLruCache<K, V>(capacity: number, onEvict?: (key: K, value: V) => void): LruCache<K, V> {
  // A Map iterates in insertion order, so re-inserting on use keeps the oldest entry first.
  const entries = new Map<K, V>()

  return {
    get(key) {
      if (!entries.has(key)) return undefined
      const value = entries.get(key) as V
      entries.delete(key)
      entries.set(key, value)
      return value
    },
    set(key, value) {
      if (entries.has(key)) {
        const old = entries.get(key) as V
        entries.delete(key)
        if (old !== value) onEvict?.(key, old)
      }
      entries.set(key, value)
      while (entries.size > capacity) {
        const [oldestKey, oldestValue] = entries.entries().next().value as [K, V]
        entries.delete(oldestKey)
        onEvict?.(oldestKey, oldestValue)
      }
    },
    has: (key) => entries.has(key),
    clear() {
      const removed = [...entries]
      entries.clear()
      for (const [key, value] of removed) onEvict?.(key, value)
    },
    get size() {
      return entries.size
    },
  }
}
