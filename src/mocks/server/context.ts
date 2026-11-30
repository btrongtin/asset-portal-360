import { createMemoryStorage, type KeyValueStorage } from '@/shared/lib/storage'

/**
 * Everything the mock server depends on, injected so tests can control it.
 * Later tasks add the asset source, demo controls and request log here.
 */
export interface MockServerContext {
  /** Persists the mock database across reloads (localStorage in the browser). */
  storage: KeyValueStorage
  now: () => number
}

function browserStorage(): KeyValueStorage {
  try {
    return window.localStorage
  } catch {
    // Storage can be blocked (privacy settings); the demo still works for one page load.
    return createMemoryStorage()
  }
}

export function createBrowserContext(): MockServerContext {
  return { storage: browserStorage(), now: () => Date.now() }
}
