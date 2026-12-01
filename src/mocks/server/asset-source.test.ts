import { afterEach, expect, test, vi } from 'vitest'
import { createFetchAssetSource } from './asset-source'

afterEach(() => {
  vi.unstubAllGlobals()
})

test('reads the bytes of the frame url', async () => {
  const fetchMock = vi.fn(() => Promise.resolve(new Response(new Uint8Array([1, 2, 3]))))
  vi.stubGlobal('fetch', fetchMock)
  const source = createFetchAssetSource((variant, size, index) => `http://cdn/${variant}/${size}/${index}.webp`)

  expect(await source.readFrame('fjord', '1600', 7)).toEqual(new Uint8Array([1, 2, 3]))
  const [request] = fetchMock.mock.calls[0] as unknown as [Request]
  expect(request.url).toBe('http://cdn/fjord/1600/7.webp')
})

test('the server reads frames past the mock handlers, so simulated frame failures never break a zip', async () => {
  const fetchMock = vi.fn((_request: Request) => Promise.resolve(new Response(new Uint8Array([1]))))
  vi.stubGlobal('fetch', fetchMock)
  await createFetchAssetSource(() => 'http://cdn/a.webp').readFrame('stone', '800', 9)

  const [request] = fetchMock.mock.calls[0]
  // msw's bypass() marks the request so no handler (and no request log entry) sees it.
  expect(request.headers.get('accept')).toContain('msw/passthrough')
})

test('a missing frame rejects instead of zipping an error page', async () => {
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('Not found', { status: 404 })))
  const source = createFetchAssetSource(() => 'http://cdn/missing.webp')

  await expect(source.readFrame('stone', '800', 0)).rejects.toThrow('404')
})
