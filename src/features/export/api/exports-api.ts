import type { CreateExportRequest, ExportEstimate, ExportJob } from '@/domain/export'
import { apiFetch } from '@/shared/api/http'

const exportPath = (exportId: string) => `/api/exports/${encodeURIComponent(exportId)}`

/** Creates a packaging job. Sending the same key again returns the same job. */
export function createExport(request: CreateExportRequest, idempotencyKey: string): Promise<{ exportId: string }> {
  return apiFetch('/api/exports', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(request),
  })
}

export function getExport(exportId: string, signal?: AbortSignal): Promise<ExportJob> {
  return apiFetch(exportPath(exportId), { signal })
}

/** Cancels the job on the server (DELETE), not just in the UI. */
export function cancelExport(exportId: string): Promise<void> {
  return apiFetch(exportPath(exportId), { method: 'DELETE' })
}

/** Absolute URL of the export's file (resumable with Range), for the download manager. */
export function exportFileUrl(exportId: string): string {
  return new URL(`${exportPath(exportId)}/file`, window.location.href).href
}

export function getEstimate(request: CreateExportRequest, signal?: AbortSignal): Promise<ExportEstimate> {
  const query = new URLSearchParams({
    productId: request.productId,
    variantIds: request.variantIds.join(','),
    preset: request.preset,
  })
  return apiFetch(`/api/exports/estimate?${query.toString()}`, { signal })
}
