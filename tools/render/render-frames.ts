/**
 * Renders the turntable for every colour variant at 1600×1000, writes WebP frames
 * at 1600×1000 and 800×500 into public/assets/wrenmoor-sofa/{variant}/{size}/,
 * then writes the byte-size manifest the mock API reads.
 *
 *   npm run render:frames -- [--samples 256] [--mode pathtrace|raster]
 *                            [--variants stone,fjord] [--frames 0,18] [--force]
 *
 * Frames that already exist are skipped unless --force is given, so an
 * interrupted run can be resumed. The manifest is written from the files on disk
 * once every frame exists.
 */
import { existsSync } from 'node:fs'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import sharp from 'sharp'
import { FRAME_DIMENSIONS, FRAME_SIZES, type FrameSize, type FramesManifest } from '../../src/domain/frame-size.ts'
import { callRenderApi, dataUrlToBuffer, openRenderBrowser } from './render-browser.ts'
import type { RenderMode } from './scene.ts'
import { FRAME_COUNT } from './turntable.ts'
import { VARIANTS, type VariantId } from './variants.ts'

const PRODUCT_ID = 'wrenmoor-sofa'
const ASSETS_DIR = fileURLToPath(new URL(`../../public/assets/${PRODUCT_ID}/`, import.meta.url))
const MANIFEST_FILE = fileURLToPath(new URL('../../src/mocks/data/frames-manifest.json', import.meta.url))
const PHOTO_MODES = ['pathtrace', 'raster'] as const satisfies RenderMode[]
const WEBP_QUALITY: Record<FrameSize, number> = { '800': 80, '1600': 82 }

function framePath(variant: VariantId, size: FrameSize, index: number): string {
  return `${ASSETS_DIR}${variant}/${size}/frame-${String(index).padStart(2, '0')}.webp`
}

function parseList<T>(value: string | undefined, all: readonly T[], parse: (item: string) => T): T[] {
  if (!value) return [...all]
  const items = value.split(',').map(parse)
  for (const item of items) if (!all.includes(item)) throw new Error(`Unknown value: ${String(item)}`)
  return items
}

function options() {
  const { values } = parseArgs({
    options: {
      samples: { type: 'string', default: '256' },
      mode: { type: 'string', default: 'pathtrace' },
      variants: { type: 'string' },
      frames: { type: 'string' },
      force: { type: 'boolean', default: false },
    },
  })
  const mode = PHOTO_MODES.find((candidate) => candidate === values.mode)
  if (!mode) throw new Error(`--mode must be one of ${PHOTO_MODES.join(', ')}`)
  const allFrames = Array.from({ length: FRAME_COUNT }, (_, index) => index)
  return {
    samples: Number(values.samples),
    mode,
    variants: parseList(values.variants, VARIANTS.map((v) => v.id), (id) => id as VariantId),
    frames: parseList(values.frames, allFrames, Number),
    force: values.force,
  }
}

async function writeFrame(png: Buffer, variant: VariantId, index: number): Promise<void> {
  for (const size of FRAME_SIZES) {
    const target = framePath(variant, size, index)
    await mkdir(dirname(target), { recursive: true })
    await sharp(png)
      .resize(FRAME_DIMENSIONS[size].width, FRAME_DIMENSIONS[size].height, { kernel: 'lanczos3' })
      .webp({ quality: WEBP_QUALITY[size] })
      .toFile(target)
  }
}

function isComplete(): boolean {
  return VARIANTS.every((variant) =>
    FRAME_SIZES.every((size) =>
      Array.from({ length: FRAME_COUNT }, (_, index) => framePath(variant.id, size, index)).every(existsSync),
    ),
  )
}

async function writeManifest(): Promise<void> {
  const sizesOnDisk = async (variant: VariantId, size: FrameSize) =>
    Promise.all(Array.from({ length: FRAME_COUNT }, async (_, index) => (await stat(framePath(variant, size, index))).size))
  const variantEntry = async (variant: VariantId): Promise<Record<FrameSize, number[]>> => ({
    '800': await sizesOnDisk(variant, '800'),
    '1600': await sizesOnDisk(variant, '1600'),
  })
  const manifest: FramesManifest = {
    productId: PRODUCT_ID,
    frameCount: FRAME_COUNT,
    variants: { stone: await variantEntry('stone'), fjord: await variantEntry('fjord') },
  }
  await writeFile(MANIFEST_FILE, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`manifest written: ${MANIFEST_FILE}`)
}

function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000)
  return `${minutes}m${String(Math.round((ms % 60_000) / 1000)).padStart(2, '0')}s`
}

async function main(): Promise<void> {
  const { samples, mode, variants, frames, force } = options()
  const renderer = await openRenderBrowser()
  console.log(`GPU: ${renderer.gpuName}`)
  console.log(`mode ${mode}, ${samples} samples, variants ${variants.join('/')}, ${frames.length} frames each`)

  try {
    for (const variant of variants) {
      const todo = frames.filter((index) => force || !FRAME_SIZES.every((size) => existsSync(framePath(variant, size, index))))
      if (todo.length === 0) continue
      await callRenderApi(renderer.page, 'init', { variant, width: 1600, height: 1000, mode })
      const started = Date.now()
      for (const [done, index] of todo.entries()) {
        const frameStarted = Date.now()
        const png = dataUrlToBuffer(await callRenderApi(renderer.page, 'renderFrame', index, samples))
        await writeFrame(png, variant, index)
        const eta = ((Date.now() - started) / (done + 1)) * (todo.length - done - 1)
        console.log(`${variant} frame ${index}: ${formatDuration(Date.now() - frameStarted)} (${done + 1}/${todo.length}, ~${formatDuration(eta)} left)`)
      }
    }
  } finally {
    await renderer.close()
  }

  if (isComplete()) await writeManifest()
  else console.log('Not every frame exists yet; manifest not written.')
}

await main()
