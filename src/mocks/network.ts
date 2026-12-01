/**
 * The only module that touches `msw/experimental`. The mock API runs inside
 * the page (no Service Worker) so streamed bodies keep real progress and
 * request timing on every supported browser. Switching to `setupWorker`
 * later only changes this file.
 */
import { FetchInterceptor } from '@mswjs/interceptors/fetch'
import type { RequestHandler } from 'msw'
import { defineNetwork, InterceptorSource } from 'msw/experimental'
import { createHandlers } from './handlers'
import { createBrowserContext, type MockServerContext } from './server/context'

export interface MockNetwork {
  enable(): Promise<void>
  disable(): Promise<void>
}

export function createMockNetwork(handlers: RequestHandler[]): MockNetwork {
  const network = defineNetwork({
    sources: [new InterceptorSource({ interceptors: [new FetchInterceptor()] })],
    handlers,
    onUnhandledFrame: 'bypass',
    // No console log per request: msw would clone every response and read the clone in
    // full (doubling an 80 MB download), and a body that breaks mid-stream (simulated
    // network loss) would leave that read as an unhandled rejection. The Demo controls
    // request log shows the traffic instead.
    context: { quiet: true },
  })

  return {
    async enable() {
      await network.enable()
    },
    async disable() {
      await network.disable()
    },
  }
}

/** What the app may touch of the running mock: the Demo controls and the request log. */
export type MockHandles = Pick<MockServerContext, 'control' | 'log'>

let active: MockHandles | null = null

/**
 * Starts the in-page mock API once and returns its handles (later calls return the
 * same ones). The app gets the Demo controls through this, never by importing msw.
 */
export async function startMockNetwork(): Promise<MockHandles> {
  if (active) return active
  const ctx = createBrowserContext()
  await createMockNetwork(createHandlers(ctx)).enable()
  active = { control: ctx.control, log: ctx.log }
  return active
}
