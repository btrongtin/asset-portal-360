import { HttpResponse, http } from 'msw/http'
import { afterEach, expect, test } from 'vitest'
import { createMockNetwork } from './network'

let net: ReturnType<typeof createMockNetwork> | null = null

afterEach(async () => {
  await net?.disable()
  net = null
})

test('intercepts matching fetch and bypasses the rest', async () => {
  net = createMockNetwork([http.get('http://test/api/ping', () => HttpResponse.json({ ok: true }))])
  await net.enable()

  expect(await (await fetch('http://test/api/ping')).json()).toEqual({ ok: true })
  // Unhandled requests go to the real network; nothing listens on port 9.
  await expect(fetch('http://127.0.0.1:9/nope')).rejects.toThrow()
})

test('streams a mocked body chunk by chunk', async () => {
  const encoder = new TextEncoder()
  net = createMockNetwork([
    http.get('http://test/api/stream', () => {
      const parts = ['a', 'b', 'c']
      // Chunks arrive over time, like a throttled download.
      const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          await new Promise((resolve) => setTimeout(resolve, 10))
          const part = parts.shift()
          if (part === undefined) controller.close()
          else controller.enqueue(encoder.encode(part))
        },
      })
      return new HttpResponse(stream, { headers: { 'Content-Length': '3' } })
    }),
  ])
  await net.enable()

  const res = await fetch('http://test/api/stream')
  const reader = res.body!.getReader()
  const chunks: string[] = []
  const decoder = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(decoder.decode(value))
  }

  expect(chunks).toEqual(['a', 'b', 'c'])
  expect(res.headers.get('Content-Length')).toBe('3')
})

test('a body that breaks mid-stream rejects only for the reader, with nothing left unhandled', async () => {
  const unhandled: unknown[] = []
  const onUnhandled = (reason: unknown) => unhandled.push(reason)
  process.on('unhandledRejection', onUnhandled)
  net = createMockNetwork([
    http.get('http://test/api/broken', () => {
      let sent = false
      const stream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          await new Promise((resolve) => setTimeout(resolve, 10))
          if (sent) controller.error(new Error('Simulated network loss'))
          else controller.enqueue(new Uint8Array(4))
          sent = true
        },
      })
      return new HttpResponse(stream, { headers: { 'Content-Length': '8' } })
    }),
  ])
  await net.enable()

  const response = await fetch('http://test/api/broken')
  await expect(response.arrayBuffer()).rejects.toThrow()
  await new Promise((resolve) => setTimeout(resolve, 50))
  process.off('unhandledRejection', onUnhandled)
  expect(unhandled).toEqual([])
})
