import { bypass, type RequestHandler } from 'msw'
import { HttpResponse, http } from 'msw/http'
import type { MockServerContext } from '../server/context'
import { logged } from './logged'

/** "Fail some frames" breaks every 9th frame (not the first one, which the viewer shows first). */
const FAILING_FRAME_STEP = 9

function frameIndex(pathname: string): number | null {
  const match = /frame-(\d+)\.webp$/.exec(pathname)
  return match ? Number(match[1]) : null
}

/**
 * Only the URL goes to the host, never the page's request: its abort signal would
 * break the body msw is piping when the viewer cancels a frame (a colour switch),
 * and that error surfaces as an unhandled "Failed to fetch". A cancelled frame
 * still finishes downloading in the background (one small file).
 */
const fromHost = (url: string) => fetch(bypass(url))

/**
 * GET /assets/*: frame files come from the static host as they are. The handler only
 * logs them and, with "Fail some frames" on, answers 500 the first time a few frames
 * are asked for, so the viewer's retry and nearest-frame fallback show.
 */
export function assetHandlers(
  ctx: MockServerContext,
  fetchFromHost: (url: string) => Promise<Response> = fromHost,
): RequestHandler[] {
  const failedOnce = new Set<string>()

  return [
    http.get(
      '/assets/*',
      logged(ctx, async ({ request }) => {
        const { pathname } = new URL(request.url)
        const index = frameIndex(pathname)
        const shouldFail =
          ctx.control.settings.get().failSomeFrames &&
          index !== null &&
          index > 0 &&
          index % FAILING_FRAME_STEP === 0 &&
          !failedOnce.has(pathname)
        if (shouldFail) {
          failedOnce.add(pathname)
          return new HttpResponse(null, { status: 500 })
        }
        try {
          return await fetchFromHost(request.url)
        } catch {
          // The host is unreachable (e.g. the browser is offline): the viewer sees a network error.
          return HttpResponse.error()
        }
      }),
    ),
  ]
}
