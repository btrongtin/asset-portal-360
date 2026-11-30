import type { VariantId } from '@/domain/variant'
import { createMemoryStorage, type KeyValueStorage } from '@/shared/lib/storage'
import { createDemoControl, type DemoControl } from '../control/demo-control'
import { frameUrl } from '../data/product'
import { type AssetSource, createFetchAssetSource } from './asset-source'

/**
 * Everything the mock server depends on, injected so tests can control it.
 * Task 5.1 adds the request log here.
 */
export interface MockServerContext {
  /** Persists the mock database across reloads (localStorage in the browser). */
  storage: KeyValueStorage
  now: () => number
  /** Server and network behaviour set from the Demo controls panel. */
  control: DemoControl
  /** Where export zips read frame files from. */
  assets: AssetSource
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
  const storage = browserStorage()
  return {
    storage,
    now: () => Date.now(),
    control: createDemoControl(storage),
    // Variant ids reaching the asset source were validated against the manifest.
    assets: createFetchAssetSource((variantId, size, index) => frameUrl(variantId as VariantId, size, index)),
  }
}
