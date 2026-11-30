/**
 * Renders the turntable for every colour variant at 1600×1000, writes WebP frames
 * at 1600×1000 and 800×500 into public/assets/wrenmoor-sofa/{variant}/{size}/,
 * then writes the byte-size manifest the mock API reads.
 *
 *   npm run render:frames -- [--samples 256] [--mode pathtrace|raster]
 *                            [--variants stone,fjord] [--frames 0,18] [--force]
 *
 * Each finished frame is recorded with its samples and mode (.cache/render-record.json).
 * A rerun skips frames on disk recorded with the same settings, so an interrupted
 * run resumes; --force renders the requested frames anyway. The manifest is written
 * from the files on disk once every frame exists and all share one set of settings.
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import sharp from 'sharp'
import { FRAME_DIMENSIONS, FRAME_SIZES, type FrameSize, type FramesManifest, frameAssetPath } from '../../src/domain/frame-size.ts'
import { RENDER_RECORD_FILE } from './paths.ts'
import { callRenderApi, dataUrlToBuffer, openRenderBrowser } from './render-browser.ts'
import { commonSettings, type FrameSettings, framesToRender, recordKey, type RenderRecord } from './render-record.ts'
import type { RenderMode } from './scene.ts'
import { FRAME_COUNT } from './turntable.ts'
import { VARIANTS, type VariantId } from './variants.ts'

const PRODUCT_ID: FramesManifest['productId'] = 'wrenmoor-sofa'
const ASSETS_DIR = fileURLToPath(new URL('../../public/assets/', import.meta.url))
const MANIFEST_FILE = fileURLToPath(new URL('../../src/mocks/data/frames-manifest.json', import.meta.url))
const PHOTO_MODES = ['pathtrace', 'raster'] as const satisfies RenderMode[]
const WEBP_QUALITY: Record<FrameSize, number> = { '800': 80, '1600': 82 }

function framePath(variant: VariantId, size: FrameSize, index: number): string {
  return ASSETS_DIR + frameAssetPath(PRODUCT_ID, variant, size, index)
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
  return {
    samples: Number(values.samples),
    mode,
    variants: parseList(values.variants, VARIANTS.map((v) => v.id), (id) => id as VariantId),
    frames: parseList(values.frames, ALL_FRAMES, Number),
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

function isOnDisk(variant: VariantId, index: number): boolean {
  return FRAME_SIZES.every((size) => existsSync(framePath(variant, size, index)))
}

const ALL_FRAMES = Array.from({ length: FRAME_COUNT }, (_, index) => index)

function isComplete(): boolean {
  return VARIANTS.every((variant) => ALL_FRAMES.every((index) => isOnDisk(variant.id, index)))
}

async function readRecord(): Promise<RenderRecord> {
  if (!existsSync(RENDER_RECORD_FILE)) return {}
  return JSON.parse(await readFile(RENDER_RECORD_FILE, 'utf8')) as RenderRecord
}

async function saveRecord(record: RenderRecord): Promise<void> {
  await writeFile(RENDER_RECORD_FILE, `${JSON.stringify(record, null, 2)}
`)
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
  const settings: FrameSettings = { samples, mode }
  const record = await readRecord()
  const renderer = await openRenderBrowser()
  console.log(`GPU: ${renderer.gpuName}`)
  console.log(`mode ${mode}, ${samples} samples, variants ${variants.join('/')}, ${frames.length} frames each`)

  try {
    for (const variant of variants) {
      const todo = framesToRender(frames, variant, settings, record, { force, onDisk: (index) => isOnDisk(variant, index) })
      if (todo.length === 0) continue
      await callRenderApi(renderer.page, 'init', { variant, width: 1600, height: 1000, mode })
      const started = Date.now()
      for (const [done, index] of todo.entries()) {
        const frameStarted = Date.now()
        const png = dataUrlToBuffer(await callRenderApi(renderer.page, 'renderFrame', index, samples))
        await writeFrame(png, variant, index)
        record[recordKey(variant, index)] = settings
        await saveRecord(record)
        const eta = ((Date.now() - started) / (done + 1)) * (todo.length - done - 1)
        console.log(`${variant} frame ${index}: ${formatDuration(Date.now() - frameStarted)} (${done + 1}/${todo.length}, ~${formatDuration(eta)} left)`)
      }
    }
  } finally {
    await renderer.close()
  }

  if (!isComplete()) {
    console.log('Not every frame exists yet; manifest not written.')
    return
  }
  const shared = commonSettings(record, VARIANTS.flatMap((variant) => ALL_FRAMES.map((index) => recordKey(variant.id, index))))
  if (!shared) {
    console.error('Frames were rendered with different settings; manifest not written. Re-render with --force.')
    process.exitCode = 1
    return
  }
  await writeManifest()
  console.log(`all ${ALL_FRAMES.length * VARIANTS.length} frames: ${shared.mode}, ${shared.samples} samples`)
}

await main()
