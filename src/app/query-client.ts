import { QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/shared/api/http'

const MAX_RETRIES = 2

/** Retries network errors and 5xx a couple of times; a 4xx (or an unreadable 2xx) will not change on retry. */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.status < 500) && failureCount < MAX_RETRIES,
      },
    },
  })
}
