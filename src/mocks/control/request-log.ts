import { createStore, type Store } from '@/shared/lib/store'

/** Entries kept; older ones drop off. */
export const REQUEST_LOG_LIMIT = 200

/** One request the mock server answered, for the Demo controls log (mock requests are not in DevTools). */
export interface RequestLogEntry {
  id: number
  time: number
  method: string
  url: string
  status: number | 'network-error'
  range: string | null
  ifRange: string | null
  /** Body bytes sent so far; grows while a download streams. */
  bytes: number
}

export interface RequestLog {
  /** Newest first. */
  entries: Store<RequestLogEntry[]>
  add(entry: Omit<RequestLogEntry, 'id'>): number
  updateBytes(id: number, bytes: number): void
  clear(): void
}

export function createRequestLog(): RequestLog {
  const entries = createStore<RequestLogEntry[]>([])
  let nextId = 1

  return {
    entries,
    add(entry) {
      const id = nextId++
      entries.set((list) => [{ ...entry, id }, ...list].slice(0, REQUEST_LOG_LIMIT))
      return id
    },
    updateBytes(id, bytes) {
      entries.set((list) =>
        list.some((e) => e.id === id) ? list.map((e) => (e.id === id ? { ...e, bytes } : e)) : list,
      )
    },
    clear: () => entries.set([]),
  }
}
