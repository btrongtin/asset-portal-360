import type { RequestHandler } from 'msw'
import type { CreateExportRequest } from '@/domain/export'
import { HttpResponse, http } from 'msw/http'
import { PACKAGING_MS_PER_IMAGE } from '../control/demo-control'
import { framesManifest } from '../data/frames-manifest'
import type { MockServerContext } from '../server/context'
import { createMockDb } from '../server/db'
import { describeExport, parseExportRequest } from '../server/export-content'
import { computeJobState } from '../server/job-progress'
import { errorResponse } from '../server/responses'
import { logged } from './logged'

const invalidRequest = () =>
  errorResponse(400, { code: 'invalid_request', message: 'Choose at least one colour and a known preset.' })

const jobNotFound = (id: string) => errorResponse(404, { code: 'not_found', message: `Export "${id}" not found.` })

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json()
  } catch {
    return null
  }
}

/** Export job endpoints (demo-scope §3). Packaging progress is derived from the clock, see job-progress.ts. */
export function exportHandlers(ctx: MockServerContext): RequestHandler[] {
  const db = createMockDb(ctx.storage)
  // A simulated outage answers like an unreachable server: fetch rejects.
  const networkDown = () => (ctx.control.network.get().down ? HttpResponse.error() : null)

  function createJob(request: CreateExportRequest, idempotencyKey: string) {
    const { fileCount, sizeBytes, fileName } = describeExport(request, framesManifest)
    const { packagingSpeed } = ctx.control.settings.get()
    return db.createJob(
      {
        ...request,
        total: fileCount,
        sizeBytes,
        fileName,
        createdAt: ctx.now(),
        msPerImage: PACKAGING_MS_PER_IMAGE[packagingSpeed],
        failAt: ctx.control.consumeFailNextPackaging() ? Math.floor(fileCount / 2) : null,
        cancelledAt: null,
      },
      idempotencyKey,
    )
  }

  return [
    // Registered before /:id so "estimate" is not read as a job id.
    http.get(
      '/api/exports/estimate',
      logged(ctx, ({ request }) => {
        const down = networkDown()
        if (down) return down
        const query = new URL(request.url).searchParams
        const parsed = parseExportRequest(
          {
            productId: query.get('productId'),
            variantIds: (query.get('variantIds') ?? '').split(',').filter(Boolean),
            preset: query.get('preset'),
          },
          framesManifest,
        )
        if (!parsed) return invalidRequest()
        const { fileCount, sizeBytes } = describeExport(parsed, framesManifest)
        return HttpResponse.json({ fileCount, sizeBytes })
      }),
    ),

    http.post(
      '/api/exports',
      logged(ctx, async ({ request }) => {
        const down = networkDown()
        if (down) return down
        const key = request.headers.get('Idempotency-Key')
        if (!key) {
          return errorResponse(400, { code: 'missing_idempotency_key', message: 'Idempotency-Key header is required.' })
        }
        const parsed = parseExportRequest(await readJson(request), framesManifest)
        if (!parsed) return invalidRequest()

        // A repeated request (double click, retry after a lost response) gets the same job
        // and must not use up the one-shot "fail next packaging" switch.
        const job = db.findJobByKey(key) ?? createJob(parsed, key)
        return HttpResponse.json({ exportId: job.id }, { status: 202 })
      }),
    ),

    http.get(
      '/api/exports/:id',
      logged(ctx, ({ params }) => {
        const down = networkDown()
        if (down) return down
        const id = String(params.id)
        const job = db.getJob(id)
        return job ? HttpResponse.json(computeJobState(job, ctx.now())) : jobNotFound(id)
      }),
    ),

    http.delete(
      '/api/exports/:id',
      logged(ctx, ({ params }) => {
        const down = networkDown()
        if (down) return down
        const id = String(params.id)
        return db.cancelJob(id, ctx.now()) ? new HttpResponse(null, { status: 204 }) : jobNotFound(id)
      }),
    ),
  ]
}
