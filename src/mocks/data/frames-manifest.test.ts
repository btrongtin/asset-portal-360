import { statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { describe, expect, test } from 'vitest'
import { FRAME_DIMENSIONS, FRAME_SIZES, type FrameSize, frameAssetPath } from '@/domain/frame-size'
import { VARIANT_IDS, type VariantId } from '@/domain/variant'
import { framesManifest } from './frames-manifest'

const ASSETS_DIR = fileURLToPath(new URL('../../../public/assets/', import.meta.url))

function framePath(variant: VariantId, size: FrameSize, index: number): string {
  return ASSETS_DIR + frameAssetPath(framesManifest.productId, variant, size, index)
}

describe('frames manifest', () => {
  test('every manifest entry matches a file on disk', () => {
    expect(framesManifest.frameCount).toBe(72)
    for (const variant of VARIANT_IDS) {
      for (const size of FRAME_SIZES) {
        const bytes = framesManifest.variants[variant][size]
        expect(bytes).toHaveLength(72)
        bytes.forEach((expected, index) => {
          expect(statSync(framePath(variant, size, index)).size).toBe(expected)
        })
      }
    }
  })

  test('frames have the expected dimensions', async () => {
    for (const variant of VARIANT_IDS) {
      for (const size of FRAME_SIZES) {
        for (const index of [0, 35, 71]) {
          const { width, height, format } = await sharp(framePath(variant, size, index)).metadata()
          expect({ width, height, format }).toEqual({ ...FRAME_DIMENSIONS[size], format: 'webp' })
        }
      }
    }
  })

  test('total asset size stays under 40 MB', () => {
    const total = VARIANT_IDS.flatMap((variant) => FRAME_SIZES.flatMap((size) => framesManifest.variants[variant][size]))
      .reduce((sum, bytes) => sum + bytes, 0)
    expect(total).toBeLessThan(40 * 1024 * 1024)
  })
})
