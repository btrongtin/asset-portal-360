import type { ExportPresetId } from './product'

export type ExportStatus = 'queued' | 'processing' | 'ready' | 'failed' | 'cancelled'

export interface ApiErrorBody {
  code: string
  message: string
  /** Set on export errors so the UI can say which step failed and what to do next. */
  stage?: 'packaging' | 'download'
}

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
