import type { VariantId } from '@/domain/variant'
import { browserStorage, type KeyValueStorage } from '@/shared/lib/storage'
import { createDemoControl, type DemoControl } from '../control/demo-control'
import { createRequestLog, type RequestLog } from '../control/request-log'
import { frameUrl } from '../data/product'
import { type AssetSource, createFetchAssetSource } from './asset-source'

/** Everything the mock server depends on, injected so tests can control it. */
export interface MockServerContext {
  /** Persists the mock database across reloads (localStorage in the browser). */
  storage: KeyValueStorage
  now: () => number
  /** Server and network behaviour set from the Demo controls panel. */
  control: DemoControl
  /** Where export zips read frame files from. */
  assets: AssetSource
  /** Every request the mock answered, shown in the Demo controls panel. */
  log: RequestLog
}

export function createBrowserContext(): MockServerContext {
  const storage = browserStorage()
  return {
    storage,
    now: () => Date.now(),
    control: createDemoControl(storage),
    // Variant ids reaching the asset source were validated against the manifest.
    assets: createFetchAssetSource((variantId, size, index) => frameUrl(variantId as VariantId, size, index)),
    log: createRequestLog(),
  }
}
