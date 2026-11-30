import type { RequestHandler } from 'msw'
import { HttpResponse, http } from 'msw/http'
import { DOWNLOAD_BYTES_PER_SECOND } from '../control/demo-control'
import { framesManifest } from '../data/frames-manifest'
import { createThrottledStream } from '../server/byte-stream'
import type { MockServerContext } from '../server/context'
import { createMockDb } from '../server/db'
import { createExportContent } from '../server/export-content'
import { computeJobState } from '../server/job-progress'
import { errorResponse } from '../server/responses'
import { logged } from './logged'

/** First byte of an open-ended `Range: bytes=N-`; other range forms are not served (the whole file is). */
function rangeStart(header: string | null): number | null {
  const match = header === null ? null : /^bytes=(\d+)-$/.exec(header.trim())
  return match ? Number(match[1]) : null
}

/**
 * GET /api/exports/:id/file: the export file, streamed at the Demo controls speed,
 * resumable with `Range: bytes=N-` + `If-Range: <ETag>` (demo-scope §3).
 */
export function exportFileHandlers(ctx: MockServerContext): RequestHandler[] {
  const db = createMockDb(ctx.storage)
  const content = createExportContent(ctx.assets, framesManifest)
  const etagOf = (jobId: string) => `"${jobId}-v${ctx.control.fileVersion}"`

  return [
    http.get(
      '/api/exports/:id/file',
      logged(ctx, async ({ request, params }, trackBytes) => {
        if (ctx.control.network.get().down) return HttpResponse.error()
        const failing = () => ctx.control.settings.get().failFileRequests
        if (failing()) {
          return errorResponse(503, {
            code: 'server_error',
            message: 'The file server is unavailable.',
            stage: 'download',
          })
        }
        const id = String(params.id)
        const job = db.getJob(id)
        if (!job) {
          return errorResponse(404, { code: 'not_found', message: `Export "${id}" not found.`, stage: 'download' })
        }
        if (computeJobState(job, ctx.now()).status !== 'ready') {
          return errorResponse(409, { code: 'not_ready', message: 'The export is not ready yet.', stage: 'download' })
        }

        const body = await content.body(job)
        const etag = etagOf(id)
        const from = rangeStart(request.headers.get('Range'))
        const ifRange = request.headers.get('If-Range')
        const partial =
          from !== null && !ctx.control.settings.get().ignoreRange && (ifRange === null || ifRange === etag)

        if (partial && from >= body.size) {
          return new HttpResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${body.size}` } })
        }
        const start = partial ? from : 0

        const reportBytes = trackBytes()
        let changed = false
        const stream = createThrottledStream({
          size: body.size,
          start,
          read: body.read,
          bytesPerSecond: () => DOWNLOAD_BYTES_PER_SECOND[ctx.control.settings.get().downloadSpeed],
          // "File requests fail" breaks a running transfer too, while the network stays up.
          isNetworkDown: () => ctx.control.network.get().down || failing(),
          onBytes: (sent) => {
            reportBytes(sent)
            // "File changes mid-download": a new version is published while this one is on its way.
            if (!changed && ctx.control.settings.get().fileChangesMidDownload) {
              changed = true
              ctx.control.bumpFileVersion()
            }
          },
        })

        const headers: Record<string, string> = {
          'Content-Length': String(body.size - start),
          'Accept-Ranges': 'bytes',
          ETag: etag,
          'Content-Type': job.fileName.endsWith('.zip') ? 'application/zip' : 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${job.fileName}"`,
        }
        if (partial) headers['Content-Range'] = `bytes ${start}-${body.size - 1}/${body.size}`
        return new HttpResponse(stream, { status: partial ? 206 : 200, headers })
      }),
    ),
  ]
}
