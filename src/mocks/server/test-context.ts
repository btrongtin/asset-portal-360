import type { VariantId } from '@/domain/variant'
import { createMemoryStorage } from '@/shared/lib/storage'
import { createDemoControl } from '../control/demo-control'
import { createRequestLog } from '../control/request-log'
import { framesManifest } from '../data/frames-manifest'
import type { AssetSource } from './asset-source'
import type { MockServerContext } from './context'

/** Frames whose bytes are their index, so tests never touch the network for assets. */
export const fakeAssetSource: AssetSource = {
  readFrame: (_variantId, _size, index) => Promise.resolve(new Uint8Array([index])),
}

/**
 * Frames as long as the real files (sizes from the manifest), so an export's
 * Content-Length equals the size the job reports, as it does in the browser.
 */
export const manifestSizedAssetSource: AssetSource = {
  readFrame: (variantId, size, index) =>
    Promise.resolve(new Uint8Array(framesManifest.variants[variantId as VariantId][size][index]).fill(index)),
}

/** A mock server context for tests: memory storage, a clock the test moves, fake frames. */
export function createTestContext(overrides: Partial<MockServerContext> = {}): MockServerContext {
  const storage = overrides.storage ?? createMemoryStorage()
  return {
    storage,
    now: () => 0,
    control: createDemoControl(storage),
    assets: fakeAssetSource,
    log: createRequestLog(),
    ...overrides,
  }
}
