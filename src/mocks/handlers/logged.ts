import type { HttpResponseResolver, PathParams } from 'msw'
import type { MockServerContext } from '../server/context'

type ResolverInfo<Params extends PathParams> = Parameters<HttpResponseResolver<Params>>[0]

/**
 * Call while building a streamed body: the log entry then counts the bytes the
 * stream reports instead of the response's Content-Length.
 */
export type TrackBytes = () => (sent: number) => void

async function bodySize(response: Response): Promise<number> {
  const header = response.headers.get('Content-Length')
  if (header !== null) return Number(header)
  if (response.body === null) return 0
  return (await response.clone().arrayBuffer()).byteLength
}

/**
 * Wraps a resolver so every answer lands in the request log (mock requests do not
 * show in DevTools): method, path, status or network error, Range, If-Range, bytes.
 */
export function logged<Params extends PathParams>(
  ctx: MockServerContext,
  resolve: (info: ResolverInfo<Params>, trackBytes: TrackBytes) => Response | Promise<Response>,
): HttpResponseResolver<Params> {
  return async (info) => {
    const { request } = info
    let entryId: number | null = null
    let streamed = false
    const trackBytes: TrackBytes = () => {
      streamed = true
      return (sent) => {
        if (entryId !== null) ctx.log.updateBytes(entryId, sent)
      }
    }

    const response = await resolve(info, trackBytes)
    const failed = response.type === 'error'
    const url = new URL(request.url)
    entryId = ctx.log.add({
      time: ctx.now(),
      method: request.method,
      url: url.pathname + url.search,
      status: failed ? 'network-error' : response.status,
      range: request.headers.get('Range'),
      ifRange: request.headers.get('If-Range'),
      bytes: failed || streamed ? 0 : await bodySize(response),
    })
    return response
  }
}
