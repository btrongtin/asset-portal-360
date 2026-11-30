/**
 * Writes one diffuse texture per colour variant to .cache/textures/{variant}_diff.png.
 * Fabric pixels are recoloured; the wooden frame keeps its original colour.
 */
import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'
import { fabricWeight, tintPixel } from './fabric-mask.ts'
import { DIFFUSE_FILE, TEXTURES_DIR, variantDiffuseFile } from './paths.ts'
import { VARIANTS, type Rgb } from './variants.ts'

function recolour(pixels: Buffer, channels: number, tint: Rgb): Buffer {
  const out = Buffer.from(pixels)
  for (let i = 0; i < out.length; i += channels) {
    const rgb: Rgb = [out[i] / 255, out[i + 1] / 255, out[i + 2] / 255]
    const [r, g, b] = tintPixel(rgb, fabricWeight(...rgb), tint)
    out[i] = Math.round(r * 255)
    out[i + 1] = Math.round(g * 255)
    out[i + 2] = Math.round(b * 255)
  }
  return out
}

async function main(): Promise<void> {
  await mkdir(TEXTURES_DIR, { recursive: true })
  const { data, info } = await sharp(DIFFUSE_FILE).raw().toBuffer({ resolveWithObject: true })

  for (const variant of VARIANTS) {
    const pixels = variant.tint ? recolour(data, info.channels, variant.tint) : data
    const target = variantDiffuseFile(variant.id)
    await sharp(pixels, { raw: { width: info.width, height: info.height, channels: info.channels } })
      .png()
      .toFile(target)
    console.log(`saved ${target}`)
  }
}

await main()
