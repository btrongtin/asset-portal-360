import type { FrameSize } from './frame-size'

export interface ProductVariant {
  id: string
  name: string
  frameCount: number
  /** Frame URLs per size, index = frame number. */
  frames: Record<FrameSize, string[]>
}

export type ExportPresetId = 'web-1600' | 'web-800' | 'print-png'

export interface ExportPreset {
  id: ExportPresetId
  label: string
  format: 'webp' | 'png'
  isDemoData: boolean
}

export interface Product {
  id: string
  name: string
  brand: string
  variants: ProductVariant[]
  exportPresets: ExportPreset[]
}
