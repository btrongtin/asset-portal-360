import type { VariantId } from '../../src/domain/variant.ts'

export type { VariantId }

export type Rgb = [number, number, number]

export interface Variant {
  id: VariantId
  name: string
  /** sRGB colour (0..1) for the average fabric tone, or null to keep the source texture. */
  tint: Rgb | null
}

export const VARIANTS: Variant[] = [
  { id: 'stone', name: 'Stone', tint: null },
  { id: 'fjord', name: 'Fjord', tint: [0.24, 0.35, 0.45] },
]
