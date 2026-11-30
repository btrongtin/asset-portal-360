import type { ApiErrorBody } from '@/domain/api-error'
import { isAbortError } from '@/shared/lib/async'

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

/** The request never got an answer: offline, DNS, connection dropped (fetch's TypeError is the cause). */
export class NetworkError extends Error {
  constructor(cause: unknown) {
    super('The server could not be reached.', { cause })
    this.name = 'NetworkError'
  }
}

/** What apiFetch rejects with, apart from an abort error when the caller cancels. */
export type ApiClientError = ApiError | NetworkError

async function readErrorBody(response: Response): Promise<ApiErrorBody | null> {
  try {
    const payload = (await response.json()) as { error?: ApiErrorBody }
    return payload.error ?? null
  } catch {
    return null
  }
}

function toClientError(error: unknown): unknown {
  return isAbortError(error) ? error : new NetworkError(error)
}

/**
 * Fetches a JSON API path relative to the page. Resolves the parsed body on 2xx
 * and `undefined` on 204. Throws ApiError when the server answered with an error
 * (or with a body that is not JSON) and NetworkError when it could not be reached,
 * so callers can tell "offline, try again" from "the server said no". An abort
 * rejects with the abort error unchanged.
 */
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(new URL(path, window.location.href), init)
  } catch (error) {
    throw toClientError(error)
  }
  if (!response.ok) throw new ApiError(response.status, await readErrorBody(response))
  if (response.status === 204) return undefined as T
  try {
    return (await response.json()) as T
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw toClientError(error)
    throw new ApiError(response.status, { code: 'invalid_response', message: 'The server sent an unreadable response.' })
  }
}
