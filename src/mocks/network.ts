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
import { createBrowserContext } from './server/context'

export interface MockNetwork {
  enable(): Promise<void>
  disable(): Promise<void>
}

export function createMockNetwork(handlers: RequestHandler[]): MockNetwork {
  const network = defineNetwork({
    sources: [new InterceptorSource({ interceptors: [new FetchInterceptor()] })],
    handlers,
    onUnhandledFrame: 'bypass',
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

let active: MockNetwork | null = null

/** Starts the in-page mock API once; later calls are no-ops. */
export async function startMockNetwork(): Promise<void> {
  if (active) return
  active = createMockNetwork(createHandlers(createBrowserContext()))
  await active.enable()
}
