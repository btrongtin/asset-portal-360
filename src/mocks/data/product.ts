import { type FrameSize, frameAssetPath } from '@/domain/frame-size'
import type { ExportPreset, Product, ProductVariant } from '@/domain/product'
import type { VariantId } from '@/domain/variant'
import { framesManifest } from './frames-manifest'

/** Public path of the asset store; moving to S3/CDN only changes this. */
const ASSET_BASE_URL = '/assets/'

const VARIANT_NAMES: Record<VariantId, string> = { stone: 'Stone', fjord: 'Fjord' }

const EXPORT_PRESETS: ExportPreset[] = [
  { id: 'web-1600', label: 'Web — WebP 1600px', format: 'webp', isDemoData: false },
  { id: 'web-800', label: 'Web — WebP 800px', format: 'webp', isDemoData: false },
  { id: 'print-png', label: 'Print — PNG originals (demo data)', format: 'png', isDemoData: true },
]

/** URL of a frame file in the asset store. Only the mock server builds these; the app reads them from the API. */
export function frameUrl(variant: VariantId, size: FrameSize, index: number): string {
  return ASSET_BASE_URL + frameAssetPath(framesManifest.productId, variant, size, index)
}

function variant(id: VariantId): ProductVariant {
  const { frameCount } = framesManifest
  const urls = (size: FrameSize) => Array.from({ length: frameCount }, (_, index) => frameUrl(id, size, index))
  return {
    id,
    name: VARIANT_NAMES[id],
    frameCount,
    frames: { '800': urls('800'), '1600': urls('1600') },
  }
}

export const product: Product = {
  id: framesManifest.productId,
  name: 'Wrenmoor Sofa',
  brand: 'Aldervane',
  variants: [variant('stone'), variant('fjord')],
  exportPresets: EXPORT_PRESETS,
}
