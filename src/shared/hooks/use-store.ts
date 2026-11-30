import { useSyncExternalStore } from 'react'
import type { Store } from '@/shared/lib/store'

/** The store's current value; re-renders when it changes. */
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get)
}
