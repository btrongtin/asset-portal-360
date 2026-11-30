import { bypass } from 'msw'
import type { FrameSize } from '@/domain/frame-size'

/** Where the mock server reads rendered frame files from when it builds a zip. */
export interface AssetSource {
  readFrame(variantId: string, size: FrameSize, index: number): Promise<Uint8Array>
}

/**
 * Reads frames over HTTP (the static files the host serves from public/assets).
 * The server's own reads skip the mock handlers: simulated frame failures and the
 * request log are about what the browser asks for.
 */
export function createFetchAssetSource(
  urlFor: (variantId: string, size: FrameSize, index: number) => string,
): AssetSource {
  return {
    async readFrame(variantId, size, index) {
      const url = urlFor(variantId, size, index)
      const response = await fetch(bypass(url))
      if (!response.ok) throw new Error(`Frame ${url} answered ${response.status}`)
      return new Uint8Array(await response.arrayBuffer())
    },
  }
}
