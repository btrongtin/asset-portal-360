import { fileURLToPath } from 'node:url'

/** Downloaded source assets and intermediate textures (gitignored). */
export const CACHE_DIR = fileURLToPath(new URL('./.cache/', import.meta.url))

export const MODEL_ID = 'Sofa_01'
export const HDRI_ID = 'photo_studio_01'

export const MODEL_DIR = `${CACHE_DIR}${MODEL_ID}/`
export const MODEL_FILE = `${MODEL_DIR}${MODEL_ID}_2k.gltf`
export const DIFFUSE_FILE = `${MODEL_DIR}textures/${MODEL_ID}_diff_2k.jpg`
export const HDRI_FILE = `${CACHE_DIR}${HDRI_ID}_2k.hdr`
export const TEXTURES_DIR = `${CACHE_DIR}textures/`

export function variantDiffuseFile(variantId: string): string {
  return `${TEXTURES_DIR}${variantId}_diff.png`
}
