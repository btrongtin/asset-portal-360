import type { RequestHandler } from 'msw'
import { HttpResponse, http } from 'msw/http'
import { product } from '../data/product'
import { errorResponse } from '../server/responses'

export function productHandlers(): RequestHandler[] {
  return [
    http.get('/api/products/:id', ({ params }) => {
      if (params.id !== product.id) {
        return errorResponse(404, { code: 'not_found', message: `Product "${String(params.id)}" not found.` })
      }
      return HttpResponse.json(product)
    }),
  ]
}
