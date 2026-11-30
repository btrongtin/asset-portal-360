/**
 * Starts the Vite dev server and a GPU-backed Chromium page on render.html,
 * so Node scripts can call `window.renderApi`.
 */
import { createReadStream, existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Page } from '@playwright/test'
import sharp from 'sharp'
import { createServer, type Plugin } from 'vite'
import { CACHE_URL_PATH } from './assets.ts'
import { CACHE_DIR } from './paths.ts'
import type { RenderApi } from './render-page.ts'

export interface RenderBrowser {
  page: Page
  gpuName: string
  close(): Promise<void>
}

/** Laptops with two GPUs: make Chromium pick the discrete one. */
const GPU_ARGS = ['--force_high_performance_gpu', '--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=d3d11']

const CONTENT_TYPES: Record<string, string> = {
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.hdr': 'application/octet-stream',
}

/** Vite never serves dot-folders, so expose .cache/ under CACHE_URL_PATH explicitly. */
function serveCache(): Plugin {
  return {
    name: 'render-cache',
    configureServer(server) {
      server.middlewares.use(CACHE_URL_PATH, (req, res, next) => {
        const relative = normalize(decodeURIComponent(req.url ?? '').split('?')[0]).replace(/^[\\/]+/, '')
        const file = join(CACHE_DIR, relative)
        if (relative.startsWith('..') || !existsSync(file)) return next()
        res.setHeader('Content-Type', CONTENT_TYPES[extname(file)] ?? 'application/octet-stream')
        createReadStream(file).pipe(res)
      })
    },
  }
}

export async function openRenderBrowser(): Promise<RenderBrowser> {
  // A dev server of its own: the app's Vite config (React, Tailwind) is not involved.
  const server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL('.', import.meta.url)),
    logLevel: 'warn',
    server: { port: 5190 },
    plugins: [serveCache()],
  })
  await server.listen()
  const baseUrl = server.resolvedUrls?.local[0]
  if (!baseUrl) throw new Error('Vite dev server has no local URL')

  const browser = await chromium.launch({ channel: 'chromium', args: GPU_ARGS })
  const page = await browser.newPage()
  page.on('pageerror', (error) => console.error('render page error:', error))
  await page.goto(new URL('render.html', baseUrl).href)
  await page.waitForFunction(() => 'renderApi' in window)

  const gpuName = await page.evaluate(() => window.renderApi.gpuName())
  return {
    page,
    gpuName,
    async close() {
      await browser.close()
      await server.close()
    },
  }
}

export function callRenderApi<K extends keyof RenderApi>(
  page: Page,
  method: K,
  ...args: Parameters<RenderApi[K]>
): Promise<Awaited<ReturnType<RenderApi[K]>>> {
  return page.evaluate(
    ([name, params]) => {
      const fn = window.renderApi[name] as (...a: unknown[]) => unknown
      return fn(...params)
    },
    [method, args] as const,
  ) as Promise<Awaited<ReturnType<RenderApi[K]>>>
}

export function dataUrlToBuffer(dataUrl: string): Buffer {
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')
}

export async function decodeRgba(png: Buffer): Promise<{ rgba: Uint8ClampedArray; width: number; height: number }> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { rgba: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height }
}
