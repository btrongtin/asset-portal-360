/** Colour variants that have a rendered frame set. */
export const VARIANT_IDS = ['stone', 'fjord'] as const

export type VariantId = (typeof VARIANT_IDS)[number]
