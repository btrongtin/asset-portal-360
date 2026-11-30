import { keepPreviousData, skipToken, type UseQueryResult, useQuery } from '@tanstack/react-query'
import type { CreateExportRequest, ExportEstimate } from '@/domain/export'
import type { ApiClientError } from '@/shared/api/http'
import { getEstimate } from './exports-api'

/** File count and exact size from the API; idle while `request` is null (nothing selected). */
export function useEstimate(request: CreateExportRequest | null): UseQueryResult<ExportEstimate, ApiClientError> {
  return useQuery<ExportEstimate, ApiClientError>({
    queryKey: ['export-estimate', request],
    queryFn: request ? ({ signal }) => getEstimate(request, signal) : skipToken,
    // The same choices always give the same estimate.
    staleTime: Infinity,
    // Changing a choice keeps the last estimate on screen (flagged isPlaceholderData) instead of flashing empty.
    placeholderData: keepPreviousData,
  })
}
