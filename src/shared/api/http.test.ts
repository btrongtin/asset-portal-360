// @vitest-environment jsdom
import { HttpResponse, http } from 'msw/http'
import { afterEach, expect, test } from 'vitest'
import { createMockNetwork, type MockNetwork } from '@/mocks/network'
import { ApiError, apiFetch, NetworkError } from './http'

let network: MockNetwork | null = null

async function serve(...handlers: Parameters<typeof createMockNetwork>[0]): Promise<void> {
  network = createMockNetwork(handlers)
  await network.enable()
}

afterEach(async () => {
  await network?.disable()
  network = null
})

test('apiFetch resolves the JSON body of a 2xx response', async () => {
  await serve(http.get('/api/thing', () => HttpResponse.json({ id: 1 })))
  await expect(apiFetch('/api/thing')).resolves.toEqual({ id: 1 })
})

test('apiFetch throws ApiError carrying the error body', async () => {
  const error = { code: 'export_failed', message: 'Packaging failed', stage: 'packaging' }
  await serve(http.get('/api/thing', () => HttpResponse.json({ error }, { status: 500 })))

  const thrown = await apiFetch('/api/thing').catch((e: unknown) => e)
  expect(thrown).toBeInstanceOf(ApiError)
  expect(thrown).toMatchObject({ status: 500, body: error, message: 'Packaging failed' })
})

test('apiFetch throws ApiError with a null body when the error is not JSON', async () => {
  await serve(http.get('/api/thing', () => new HttpResponse('Bad gateway', { status: 502 })))
  await expect(apiFetch('/api/thing')).rejects.toMatchObject({ status: 502, body: null })
})

test('apiFetch resolves undefined on 204', async () => {
  await serve(http.delete('/api/thing', () => new HttpResponse(null, { status: 204 })))
  await expect(apiFetch('/api/thing', { method: 'DELETE' })).resolves.toBeUndefined()
})

test('a request that never reaches the server throws NetworkError', async () => {
  await serve(http.get('/api/thing', () => HttpResponse.error()))
  const thrown = await apiFetch('/api/thing').catch((e: unknown) => e)
  expect(thrown).toBeInstanceOf(NetworkError)
  expect((thrown as NetworkError).cause).toBeInstanceOf(TypeError)
})

test('an aborted request rejects with the abort error, not NetworkError', async () => {
  await serve(http.get('/api/thing', () => HttpResponse.json({ id: 1 })))
  const controller = new AbortController()
  controller.abort()
  const thrown = await apiFetch('/api/thing', { signal: controller.signal }).catch((e: unknown) => e)
  expect(thrown).not.toBeInstanceOf(NetworkError)
  expect(thrown).toMatchObject({ name: 'AbortError' })
})

test('a 2xx body that is not JSON throws ApiError invalid_response', async () => {
  await serve(http.get('/api/thing', () => new HttpResponse('<html>', { status: 200 })))
  await expect(apiFetch('/api/thing')).rejects.toMatchObject({
    name: 'ApiError',
    status: 200,
    body: { code: 'invalid_response' },
  })
})
