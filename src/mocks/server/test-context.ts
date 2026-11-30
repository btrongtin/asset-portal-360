import { createMemoryStorage } from '@/shared/lib/storage'
import { createDemoControl } from '../control/demo-control'
import type { AssetSource } from './asset-source'
import type { MockServerContext } from './context'

/** Frames whose bytes are their index, so tests never touch the network for assets. */
export const fakeAssetSource: AssetSource = {
  readFrame: (_variantId, _size, index) => Promise.resolve(new Uint8Array([index])),
}

/** A mock server context for tests: memory storage, a clock the test moves, fake frames. */
export function createTestContext(overrides: Partial<MockServerContext> = {}): MockServerContext {
  const storage = overrides.storage ?? createMemoryStorage()
  return {
    storage,
    now: () => 0,
    control: createDemoControl(storage),
    assets: fakeAssetSource,
    ...overrides,
  }
}
