/**
 * Studio scene for the turntable: the sofa centred on its bounding box
 * (x/z centre at 0, base at y = 0), a seamless floor, the HDRI, and a fixed camera
 * looking at the sofa from the front-right three-quarter view.
 */
import {
  Box2,
  Box3,
  type Camera,
  Color,
  EquirectangularReflectionMapping,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector2,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { CACHE_URL_PATH, HDRI_FILE, MODEL_FILE, variantDiffuseFile } from './assets.ts'
import { CAMERA_AZIMUTH_DEG, FRAME_COUNT, frameYaw } from './turntable.ts'
import type { VariantId } from './variants.ts'

export type RenderMode = 'pathtrace' | 'raster' | 'silhouette'

export interface SceneOptions {
  variant: VariantId
  width: number
  height: number
  mode: RenderMode
}

export interface StudioScene {
  scene: Scene
  camera: Camera
  /** Rotate this around Y to turn the sofa; its pivot is the bounding-box centre. */
  turntable: Object3D
}

/** Frame 0 looks at the sofa from CAMERA_AZIMUTH_DEG right of its front, 15° above. */
const CAMERA_ELEVATION_DEG = 15
const CAMERA_FOV_DEG = 22
/** Share of the frame the sofa may cover at its widest angle (union of all frames). */
const FRAME_FILL = 0.88
/** Silhouettes use a fixed fill so the centring thresholds do not depend on FRAME_FILL. */
const SILHOUETTE_FILL = 0.8

const FLOOR_COLOR = new Color(0.9, 0.89, 0.87)
const Y_AXIS = new Vector3(0, 1, 0)

function cacheUrl(file: string): string {
  return `${CACHE_URL_PATH}/${file}`
}

async function loadSofa(): Promise<Mesh> {
  const gltf = await new GLTFLoader().loadAsync(cacheUrl(MODEL_FILE))
  let sofa: Mesh | undefined
  gltf.scene.traverse((child) => {
    if (child instanceof Mesh) sofa = child
  })
  if (!sofa) throw new Error('No mesh in the sofa glTF')
  return sofa
}

async function loadVariantMap(variant: VariantId): Promise<Texture> {
  const map = await new TextureLoader().loadAsync(cacheUrl(variantDiffuseFile(variant)))
  map.colorSpace = SRGBColorSpace
  map.flipY = false // glTF UV convention
  return map
}

/** Moves the geometry so its bounding box is centred on x/z and rests on y = 0. */
function centreOnFloor(mesh: Mesh): Box3 {
  mesh.geometry.computeBoundingBox()
  const box = mesh.geometry.boundingBox ?? new Box3()
  const centre = box.getCenter(new Vector3())
  mesh.geometry.translate(-centre.x, -box.min.y, -centre.z)
  mesh.geometry.computeBoundingBox()
  return mesh.geometry.boundingBox ?? box
}

/** Largest distance from the Y axis to any vertex: the sofa's turning radius. */
function turningRadius(mesh: Mesh): number {
  const positions = mesh.geometry.getAttribute('position')
  let radius = 0
  for (let i = 0; i < positions.count; i++) {
    radius = Math.max(radius, Math.hypot(positions.getX(i), positions.getZ(i)))
  }
  return radius
}

function cameraDirection(elevationDeg: number): Vector3 {
  const azimuth = (CAMERA_AZIMUTH_DEG * Math.PI) / 180
  const elevation = (elevationDeg * Math.PI) / 180
  return new Vector3(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  )
}

/** Screen-space bounds (NDC) of the sofa over all 72 turntable frames. */
function turntableBounds(camera: Camera, mesh: Mesh): Box2 {
  const positions = mesh.geometry.getAttribute('position')
  const vertex = new Vector3()
  const bounds = new Box2()
  for (let frame = 0; frame < FRAME_COUNT; frame++) {
    for (let i = 0; i < positions.count; i++) {
      vertex.fromBufferAttribute(positions, i).applyAxisAngle(Y_AXIS, frameYaw(frame)).project(camera)
      bounds.expandByPoint(new Vector2(vertex.x, vertex.y))
    }
  }
  return bounds
}

/**
 * Perspective camera on a fixed bearing, moved back and re-aimed until the sofa
 * fills FRAME_FILL of the frame at its widest or tallest angle, centred vertically.
 */
function photoCamera(aspect: number, sofa: Mesh, radius: number, height: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(CAMERA_FOV_DEG, aspect, 0.1, 100)
  const halfFovTan = Math.tan((CAMERA_FOV_DEG * Math.PI) / 360)
  const direction = cameraDirection(CAMERA_ELEVATION_DEG)
  const target = new Vector3(0, height / 2, 0)
  let distance = radius / (Math.atan(halfFovTan * aspect) * FRAME_FILL)

  for (let pass = 0; pass < 6; pass++) {
    camera.position.copy(target).addScaledVector(direction, distance)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    const bounds = turntableBounds(camera, sofa)
    const size = bounds.getSize(new Vector2())
    distance *= Math.max(size.x, size.y) / 2 / FRAME_FILL
    target.y += bounds.getCenter(new Vector2()).y * distance * halfFovTan
  }
  return camera
}

/**
 * Level orthographic camera with the same azimuth. Without perspective, a sofa that
 * turns around its centre keeps the same horizontal centre and base line in every
 * frame, so the centring check can measure the pivot directly.
 */
function silhouetteCamera(aspect: number, radius: number, height: number): OrthographicCamera {
  const halfWidth = radius / SILHOUETTE_FILL
  const halfHeight = halfWidth / aspect
  const camera = new OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0.1, 100)
  const target = new Vector3(0, height / 2, 0)
  camera.position.copy(target).addScaledVector(cameraDirection(0), 10)
  camera.lookAt(target)
  return camera
}

function studioFloor(): Mesh {
  const floor = new Mesh(
    new PlaneGeometry(80, 80),
    new MeshStandardMaterial({ color: FLOOR_COLOR, roughness: 0.9 }),
  )
  floor.rotation.x = -Math.PI / 2
  return floor
}

export async function buildStudioScene({ variant, width, height, mode }: SceneOptions): Promise<StudioScene> {
  const scene = new Scene()
  const sofa = await loadSofa()
  const bounds = centreOnFloor(sofa)
  const sofaHeight = bounds.max.y
  const radius = turningRadius(sofa)
  const aspect = width / height

  if (mode === 'silhouette') {
    sofa.material = new MeshBasicMaterial({ color: 0x000000 })
    scene.background = new Color(0xffffff)
    scene.add(sofa)
    return { scene, camera: silhouetteCamera(aspect, radius, sofaHeight), turntable: sofa }
  }

  const material = sofa.material
  if (!(material instanceof MeshStandardMaterial)) throw new Error('Expected a PBR sofa material')
  material.map = await loadVariantMap(variant)
  material.needsUpdate = true

  const environment = await new HDRLoader().loadAsync(cacheUrl(HDRI_FILE))
  environment.mapping = EquirectangularReflectionMapping
  scene.environment = environment
  scene.background = FLOOR_COLOR

  scene.add(sofa, studioFloor())
  return { scene, camera: photoCamera(aspect, sofa, radius, sofaHeight), turntable: sofa }
}
