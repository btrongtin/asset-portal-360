/** The subset of the Web Storage API the app uses; `localStorage` satisfies it. */
export interface KeyValueStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  readonly length: number
  key(index: number): string | null
}

/** In-memory storage for tests and for browsers where localStorage is unavailable. */
export function createMemoryStorage(): KeyValueStorage {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    get length() {
      return items.size
    },
    key: (index) => [...items.keys()][index] ?? null,
  }
}

/** Parsed JSON at `key`, or `fallback` when the key is missing or holds invalid JSON. */
export function readJson<T>(storage: KeyValueStorage, key: string, fallback: T): T {
  const raw = storage.getItem(key)
  if (raw === null) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

let fallback: KeyValueStorage | null = null

/**
 * localStorage, or one in-memory store for the page when the browser blocks it
 * (privacy settings): the demo still works for one page load.
 */
export function browserStorage(): KeyValueStorage {
  try {
    return window.localStorage
  } catch {
    fallback ??= createMemoryStorage()
    return fallback
  }
}

export function writeJson(storage: KeyValueStorage, key: string, value: unknown): void {
  storage.setItem(key, JSON.stringify(value))
}

/** Removes every key that starts with `prefix`. */
export function removeKeysWithPrefix(storage: KeyValueStorage, prefix: string): void {
  const keys: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key?.startsWith(prefix)) keys.push(key)
  }
  for (const key of keys) storage.removeItem(key)
}
