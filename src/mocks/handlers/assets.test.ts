// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test } from 'vitest'
import { createMemoryStorage } from '@/shared/lib/storage'
import type { DemoControl } from '../control/demo-control'
import type { RequestLog } from '../control/request-log'
import { createMockNetwork, type MockNetwork } from '../network'
import { createTestContext } from '../server/test-context'
import { assetHandlers } from './assets'

let network: MockNetwork
let control: DemoControl
let log: RequestLog
/** Stands in for the static host: every frame exists. */
let served: string[]
let hostDown: boolean

beforeEach(async () => {
  served = []
  hostDown = false
  const ctx = createTestContext({ storage: createMemoryStorage() })
  control = ctx.control
  log = ctx.log
  const fetchFromHost = (url: string) => {
    if (hostDown) return Promise.reject(new TypeError('Failed to fetch'))
    served.push(new URL(url).pathname)
    return Promise.resolve(new Response(new Uint8Array(10), { headers: { 'Content-Length': '10' } }))
  }
  network = createMockNetwork(assetHandlers(ctx, fetchFromHost))
  await network.enable()
})

afterEach(async () => {
  await network.disable()
})

const frame = (index: number) => `/assets/wrenmoor-sofa/stone/800/frame-${String(index).padStart(2, '0')}.webp`
const get = (path: string) => fetch(new URL(path, window.location.href))

test('frames come from the host and are logged', async () => {
  const response = await get(frame(1))
  expect(response.status).toBe(200)
  expect(served).toEqual([frame(1)])
  expect(log.entries.get()[0]).toMatchObject({ method: 'GET', url: frame(1), status: 200, bytes: 10 })
})

test('failSomeFrames fails a frame once then passes through', async () => {
  control.settings.set((s) => ({ ...s, failSomeFrames: true }))
  expect((await get(frame(9))).status).toBe(500)
  expect((await get(frame(9))).status).toBe(200)
  expect(served).toEqual([frame(9)])
  expect(log.entries.get().map((e) => [e.url, e.status])).toEqual([
    [frame(9), 200],
    [frame(9), 500],
  ])
})

test('failSomeFrames leaves other frames and the first frame alone', async () => {
  control.settings.set((s) => ({ ...s, failSomeFrames: true }))
  expect((await get(frame(0))).status).toBe(200)
  expect((await get(frame(10))).status).toBe(200)
  expect((await get(frame(18))).status).toBe(500)
})

test('frames pass through while failSomeFrames is off', async () => {
  expect((await get(frame(9))).status).toBe(200)
})

test('an unreachable host is a network error, not a server error', async () => {
  hostDown = true
  await expect(get(frame(1))).rejects.toThrow()
  expect(log.entries.get()[0]).toMatchObject({ url: frame(1), status: 'network-error' })
})
