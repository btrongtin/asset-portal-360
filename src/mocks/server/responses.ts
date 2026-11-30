import { HttpResponse } from 'msw/http'
import type { ApiErrorBody } from '@/domain/export'

/** Error response in the API's `{ error: { code, message, stage? } }` shape. */
export function errorResponse(status: number, error: ApiErrorBody): HttpResponse<{ error: ApiErrorBody }> {
  return HttpResponse.json({ error }, { status })
}
