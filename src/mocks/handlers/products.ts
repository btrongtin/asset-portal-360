import type { RequestHandler } from 'msw'
import { HttpResponse, http } from 'msw/http'
import { product } from '../data/product'
import type { MockServerContext } from '../server/context'
import { errorResponse } from '../server/responses'
import { logged } from './logged'

export function productHandlers(ctx: MockServerContext): RequestHandler[] {
  return [
    http.get(
      '/api/products/:id',
      logged(ctx, ({ params }) => {
        if (params.id !== product.id) {
          return errorResponse(404, { code: 'not_found', message: `Product "${String(params.id)}" not found.` })
        }
        return HttpResponse.json(product)
      }),
    ),
  ]
}
