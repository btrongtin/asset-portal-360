import type { RequestHandler } from 'msw'
import type { MockServerContext } from '../server/context'
import { exportHandlers } from './exports'
import { productHandlers } from './products'

/** Every mock API route. Handlers stay thin: logic lives in mocks/server. */
export function createHandlers(ctx: MockServerContext): RequestHandler[] {
  return [...productHandlers(), ...exportHandlers(ctx)]
}
