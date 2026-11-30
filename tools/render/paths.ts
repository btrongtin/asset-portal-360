import { fileURLToPath } from 'node:url'
import * as assets from './assets.ts'

/** Downloaded source assets and intermediate textures (gitignored). */
export const CACHE_DIR = fileURLToPath(new URL('./.cache/', import.meta.url))

export const { MODEL_ID, HDRI_ID } = assets
export const MODEL_DIR = CACHE_DIR + assets.MODEL_DIR
export const MODEL_FILE = CACHE_DIR + assets.MODEL_FILE
export const DIFFUSE_FILE = CACHE_DIR + assets.DIFFUSE_FILE
export const HDRI_FILE = CACHE_DIR + assets.HDRI_FILE
export const TEXTURES_DIR = CACHE_DIR + assets.TEXTURES_DIR
/** Settings each rendered frame was made with (see render-record.ts). */
export const RENDER_RECORD_FILE = `${CACHE_DIR}render-record.json`

export function variantDiffuseFile(variantId: string): string {
  return CACHE_DIR + assets.variantDiffuseFile(variantId)
}
