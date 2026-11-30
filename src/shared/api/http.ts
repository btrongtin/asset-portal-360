import type { ApiErrorBody } from '@/domain/export'

/** A non-2xx API response. `body` is the `{ error }` payload when the server sent one. */
export class ApiError extends Error {
  readonly status: number
  readonly body: ApiErrorBody | null

  constructor(status: number, body: ApiErrorBody | null) {
    super(body?.message ?? `Request failed with status ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

async function readErrorBody(response: Response): Promise<ApiErrorBody | null> {
  try {
    const payload = (await response.json()) as { error?: ApiErrorBody }
    return payload.error ?? null
  } catch {
    return null
  }
}

/**
 * Fetches a JSON API path relative to the page. Resolves the parsed body on 2xx,
 * `undefined` on 204, and throws ApiError otherwise. Network failures reject
 * with fetch's own error, so callers can tell "offline" from "server said no".
 */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(new URL(path, window.location.href), init)
  if (!response.ok) throw new ApiError(response.status, await readErrorBody(response))
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}
