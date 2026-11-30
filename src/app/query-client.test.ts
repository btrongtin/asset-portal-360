import { expect, test } from 'vitest'
import { ApiError, NetworkError } from '@/shared/api/http'
import { createQueryClient } from './query-client'

function shouldRetry(failureCount: number, error: unknown): boolean {
  const retry = createQueryClient().getDefaultOptions().queries?.retry
  if (typeof retry !== 'function') throw new Error('expected a retry function')
  return retry(failureCount, error as Error)
}

test('retries a network error twice', () => {
  const error = new NetworkError(new TypeError('Failed to fetch'))
  expect(shouldRetry(0, error)).toBe(true)
  expect(shouldRetry(1, error)).toBe(true)
  expect(shouldRetry(2, error)).toBe(false)
})

test('retries a server error', () => {
  expect(shouldRetry(0, new ApiError(503, null))).toBe(true)
})

test('does not retry a client error', () => {
  expect(shouldRetry(0, new ApiError(404, { code: 'not_found', message: 'Not found' }))).toBe(false)
})
