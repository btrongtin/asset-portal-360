/**
 * Entry of render.html. Exposes `window.renderApi` so Node scripts can drive the
 * renderer through Playwright and read each frame back as a PNG data URL.
 */
import { ACESFilmicToneMapping, NoToneMapping, WebGLRenderer } from 'three'
import { WebGLPathTracer } from 'three-gpu-pathtracer'
import { buildStudioScene, type SceneOptions, type StudioScene } from './scene.ts'
import { frameYaw } from './turntable.ts'

export interface RenderApi {
  init(options: SceneOptions): Promise<void>
  /** Renders frame `index`; `samples` is the path-tracing sample count (ignored by raster modes). */
  renderFrame(index: number, samples: number): Promise<string>
  /** The GPU the browser renders with (WEBGL_debug_renderer_info). */
  gpuName(): string
}

declare global {
  interface Window {
    renderApi: RenderApi
  }
}

interface Session {
  options: SceneOptions
  studio: StudioScene
  renderer: WebGLRenderer
  pathTracer: WebGLPathTracer | null
}

let session: Session | null = null

/**
 * Waits for the next animation frame. Path-tracing draws are heavy: queueing them
 * faster than the GPU finishes them makes Chrome's GPU watchdog drop the WebGL context.
 */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

function createRenderer(width: number, height: number, mode: SceneOptions['mode']): WebGLRenderer {
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(width, height)
  renderer.toneMapping = mode === 'silhouette' ? NoToneMapping : ACESFilmicToneMapping
  document.body.replaceChildren(renderer.domElement)
  return renderer
}

function createPathTracer(renderer: WebGLRenderer): WebGLPathTracer {
  const pathTracer = new WebGLPathTracer(renderer)
  // Offline render: show only the accumulated path-traced image, no preview or fade.
  pathTracer.renderDelay = 0
  pathTracer.fadeDuration = 0
  pathTracer.minSamples = 1
  pathTracer.rasterizeScene = false
  pathTracer.tiles.set(2, 2)
  pathTracer.bounces = 5
  return pathTracer
}

async function pathTrace(pathTracer: WebGLPathTracer, studio: StudioScene, samples: number): Promise<void> {
  pathTracer.setScene(studio.scene, studio.camera)
  pathTracer.reset()
  while (pathTracer.samples < samples) {
    pathTracer.renderSample()
    await nextFrame()
  }
}

window.renderApi = {
  async init(options) {
    session?.renderer.dispose()
    session?.pathTracer?.dispose()
    const renderer = createRenderer(options.width, options.height, options.mode)
    const studio = await buildStudioScene(options)
    const pathTracer = options.mode === 'pathtrace' ? createPathTracer(renderer) : null
    session = { options, studio, renderer, pathTracer }
  },

  async renderFrame(index, samples) {
    if (!session) throw new Error('renderApi.init() must run first')
    const { studio, renderer, pathTracer } = session
    studio.turntable.rotation.y = frameYaw(index)

    if (pathTracer) await pathTrace(pathTracer, studio, samples)
    else renderer.render(studio.scene, studio.camera)

    if (renderer.getContext().isContextLost()) throw new Error(`WebGL context lost while rendering frame ${index}`)
    return renderer.domElement.toDataURL('image/png')
  },

  gpuName() {
    const gl = document.createElement('canvas').getContext('webgl2')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown'
  },
}
