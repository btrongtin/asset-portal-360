import type { RequestHandler } from 'msw'
import type { MockServerContext } from '../server/context'
import { productHandlers } from './products'

/** Every mock API route. Handlers stay thin: logic lives in mocks/server. */
export function createHandlers(_ctx: MockServerContext): RequestHandler[] {
  return [...productHandlers()]
}
