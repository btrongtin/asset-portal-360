import type { ApiErrorBody } from './api-error'
import type { ExportPresetId } from './product'

export type ExportStatus = 'queued' | 'processing' | 'ready' | 'failed' | 'cancelled'

export interface ExportJob {
  id: string
  status: ExportStatus
  processed: number
  total: number
  sizeBytes?: number
  fileName?: string
  error?: ApiErrorBody
}

export interface ExportEstimate {
  fileCount: number
  sizeBytes: number
}

export interface CreateExportRequest {
  productId: string
  variantIds: string[]
  preset: ExportPresetId
}
