/**
 * Downloads the CC0 source assets from Poly Haven into tools/render/.cache/:
 * the Sofa_01 glTF (2k textures) and the photo_studio_01 HDRI (2k).
 * Files that already exist with the expected size are skipped.
 */
import { createHash } from 'node:crypto'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { HDRI_FILE, HDRI_ID, MODEL_DIR, MODEL_FILE, MODEL_ID } from './paths.ts'

const API = 'https://api.polyhaven.com/files/'

interface PolyHavenFile {
  url: string
  size: number
  md5: string
  include?: Record<string, PolyHavenFile>
}

interface PolyHavenFiles {
  gltf?: Record<string, { gltf: PolyHavenFile }>
  hdri?: Record<string, { hdr: PolyHavenFile }>
}

async function getFiles(assetId: string): Promise<PolyHavenFiles> {
  const res = await fetch(`${API}${assetId}`)
  if (!res.ok) throw new Error(`Poly Haven API ${res.status} for ${assetId}`)
  return (await res.json()) as PolyHavenFiles
}

async function hasFile(path: string, size: number): Promise<boolean> {
  try {
    return (await stat(path)).size === size
  } catch {
    return false
  }
}

async function download(file: PolyHavenFile, target: string): Promise<void> {
  if (await hasFile(target, file.size)) {
    console.log(`skip  ${target}`)
    return
  }
  const res = await fetch(file.url)
  if (!res.ok) throw new Error(`Download ${res.status}: ${file.url}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  const md5 = createHash('md5').update(bytes).digest('hex')
  if (md5 !== file.md5) throw new Error(`Checksum mismatch for ${file.url}`)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, bytes)
  console.log(`saved ${target} (${bytes.length} B)`)
}

async function main(): Promise<void> {
  const model = (await getFiles(MODEL_ID)).gltf?.['2k']?.gltf
  if (!model) throw new Error(`No 2k glTF for ${MODEL_ID}`)
  await download(model, MODEL_FILE)
  for (const [relativePath, file] of Object.entries(model.include ?? {})) {
    await download(file, `${MODEL_DIR}${relativePath}`)
  }

  const hdri = (await getFiles(HDRI_ID)).hdri?.['2k']?.hdr
  if (!hdri) throw new Error(`No 2k HDR for ${HDRI_ID}`)
  await download(hdri, HDRI_FILE)
}

await main()
