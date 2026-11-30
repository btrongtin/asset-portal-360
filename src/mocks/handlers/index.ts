import type { RequestHandler } from 'msw'
import type { MockServerContext } from '../server/context'
import { assetHandlers } from './assets'
import { exportFileHandlers } from './export-file'
import { exportHandlers } from './exports'
import { productHandlers } from './products'

/** Every mock API route. Handlers stay thin: logic lives in mocks/server. */
export function createHandlers(ctx: MockServerContext): RequestHandler[] {
  return [...productHandlers(ctx), ...exportHandlers(ctx), ...exportFileHandlers(ctx), ...assetHandlers(ctx)]
}
