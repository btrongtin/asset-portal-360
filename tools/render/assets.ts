/**
 * File names inside tools/render/.cache/, relative to that folder.
 * Browser-safe: the render page loads them over the dev server, Node scripts
 * resolve them with paths.ts.
 */
export const MODEL_ID = 'Sofa_01'
export const HDRI_ID = 'photo_studio_01'

export const MODEL_DIR = `${MODEL_ID}/`
export const MODEL_FILE = `${MODEL_DIR}${MODEL_ID}_2k.gltf`
export const DIFFUSE_FILE = `${MODEL_DIR}textures/${MODEL_ID}_diff_2k.jpg`
export const HDRI_FILE = `${HDRI_ID}_2k.hdr`
export const TEXTURES_DIR = 'textures/'

/** Where the render dev server exposes the cache folder. */
export const CACHE_URL_PATH = '/cache'

export function variantDiffuseFile(variantId: string): string {
  return `${TEXTURES_DIR}${variantId}_diff.png`
}
