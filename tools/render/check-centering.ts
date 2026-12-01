/**
 * Renders the 72 turntable frames as black silhouettes (800×500, level orthographic
 * camera) and checks that the sofa turns around its bounding-box centre:
 * - in the 4 frames where the model's axes are parallel to the image, the
 *   silhouette is centred (a pivot off the bounding-box centre shifts these);
 * - the base line never moves (no bobbing);
 * - the overall sideways drift stays small. It cannot be zero: the footprint is
 *   not symmetric front-to-back, so diagonal views lean ±1.8% even with a perfect
 *   pivot (see RENDER_SPEC.md, "Rotation centre").
 */
import { callRenderApi, dataUrlToBuffer, decodeRgba, openRenderBrowser } from './render-browser.ts'
import { analyzeSilhouette } from './silhouette.ts'
import { axisAlignedFrames, CAMERA_AZIMUTH_DEG, FRAME_COUNT } from './turntable.ts'

const WIDTH = 800
const HEIGHT = 500
const IMAGE_CENTER_X = (WIDTH - 1) / 2
const MAX_ALIGNED_OFFSET = 1
const MAX_CENTER_DRIFT = 0.04 * WIDTH
const MAX_BOTTOM_DRIFT = 2

function spread(values: number[]): number {
  return Math.max(...values) - Math.min(...values)
}

async function main(): Promise<void> {
  const renderer = await openRenderBrowser()
  console.log(`GPU: ${renderer.gpuName}`)

  try {
    await callRenderApi(renderer.page, 'init', { variant: 'stone', width: WIDTH, height: HEIGHT, mode: 'silhouette' })
    const centers: number[] = []
    const bottoms: number[] = []
    for (let index = 0; index < FRAME_COUNT; index++) {
      const png = dataUrlToBuffer(await callRenderApi(renderer.page, 'renderFrame', index, 1))
      const { rgba, width, height } = await decodeRgba(png)
      const { centerX, bottomY } = analyzeSilhouette(rgba, width, height)
      centers.push(centerX)
      bottoms.push(bottomY)
    }

    const aligned = axisAlignedFrames(CAMERA_AZIMUTH_DEG)
    const alignedOffset = Math.max(...aligned.map((index) => Math.abs(centers[index] - IMAGE_CENTER_X)))
    const centerDrift = spread(centers)
    const bottomDrift = spread(bottoms)
    const checks = [
      { label: `axis-aligned frames ${aligned.join('/')} off centre`, value: alignedOffset, max: MAX_ALIGNED_OFFSET },
      { label: 'centerX drift', value: centerDrift, max: MAX_CENTER_DRIFT },
      { label: 'bottomY drift', value: bottomDrift, max: MAX_BOTTOM_DRIFT },
    ]
    for (const { label, value, max } of checks) console.log(`${label}: ${value}px (max ${max}px)`)

    if (checks.some(({ value, max }) => value > max)) {
      console.error('centering FAILED')
      process.exitCode = 1
    } else {
      console.log('centering OK')
    }
  } finally {
    await renderer.close()
  }
}

await main()
