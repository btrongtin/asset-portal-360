import { createStore, type Store } from '@/shared/lib/store'
import { type KeyValueStorage, readJson, removeKeysWithPrefix, writeJson } from '@/shared/lib/storage'

export type Speed = 'slow' | 'normal' | 'fast'

const SPEEDS: readonly Speed[] = ['slow', 'normal', 'fast']

/** Simulated download throughput: 0.5 / 2 / 10 MB/s. */
export const DOWNLOAD_BYTES_PER_SECOND: Record<Speed, number> = { slow: 500_000, normal: 2_000_000, fast: 10_000_000 }

/** Simulated packaging time per image. */
export const PACKAGING_MS_PER_IMAGE: Record<Speed, number> = { slow: 200, normal: 60, fast: 15 }

export interface DemoSettings {
  downloadSpeed: Speed
  packagingSpeed: Speed
  /** The next export job fails halfway through packaging (one shot). */
  failNextPackaging: boolean
  /** The file endpoint answers a Range request with the whole file (200). */
  ignoreRange: boolean
  /** A few frames fail on their first request. */
  failSomeFrames: boolean
  /** The export file gets a new version (ETag) during every transfer, so no resume can match it. */
  fileChangesMidDownload: boolean
  /** The file endpoint answers 503 and a running transfer breaks, while the network stays up. */
  failFileRequests: boolean
}

export const DEFAULT_DEMO_SETTINGS: DemoSettings = {
  downloadSpeed: 'normal',
  packagingSpeed: 'normal',
  failNextPackaging: false,
  ignoreRange: false,
  failSomeFrames: false,
  fileChangesMidDownload: false,
  failFileRequests: false,
}

/** Server and network behaviour the Demo controls panel can change. */
export interface DemoControl {
  settings: Store<DemoSettings>
  network: Store<{ down: boolean }>
  dropNetwork(): void
  restoreNetwork(): void
  /** Simulates "the file changed on the server": the export file gets a new ETag. */
  bumpFileVersion(): void
  readonly fileVersion: number
  /** True once after failNextPackaging was switched on, then switches it off. */
  consumeFailNextPackaging(): boolean
  /** Clears demo settings and the mock database. */
  reset(): void
}

const SETTINGS_KEY = 'demo:settings'

function isSpeed(value: unknown): value is Speed {
  return SPEEDS.includes(value as Speed)
}

type Switch = Exclude<keyof DemoSettings, 'downloadSpeed' | 'packagingSpeed'>

const SWITCHES: readonly Switch[] = [
  'failNextPackaging',
  'ignoreRange',
  'failSomeFrames',
  'fileChangesMidDownload',
  'failFileRequests',
]

function loadSettings(storage: KeyValueStorage): DemoSettings {
  const stored = readJson<Partial<Record<keyof DemoSettings, unknown>> | null>(storage, SETTINGS_KEY, null)
  if (typeof stored !== 'object' || stored === null) return DEFAULT_DEMO_SETTINGS
  const { downloadSpeed, packagingSpeed } = stored
  if (!isSpeed(downloadSpeed) || !isSpeed(packagingSpeed)) return DEFAULT_DEMO_SETTINGS
  const settings: DemoSettings = { ...DEFAULT_DEMO_SETTINGS, downloadSpeed, packagingSpeed }
  for (const key of SWITCHES) {
    // A switch added after the settings were saved starts at its default.
    const value = stored[key] ?? DEFAULT_DEMO_SETTINGS[key]
    if (typeof value !== 'boolean') return DEFAULT_DEMO_SETTINGS
    settings[key] = value
  }
  return settings
}

export function createDemoControl(storage: KeyValueStorage): DemoControl {
  const settings = createStore(loadSettings(storage))
  const network = createStore({ down: false })
  let fileVersion = 0

  settings.subscribe(() => writeJson(storage, SETTINGS_KEY, settings.get()))

  return {
    settings,
    network,
    dropNetwork: () => network.set({ down: true }),
    restoreNetwork: () => network.set({ down: false }),
    bumpFileVersion: () => void fileVersion++,
    get fileVersion() {
      return fileVersion
    },
    consumeFailNextPackaging() {
      if (!settings.get().failNextPackaging) return false
      settings.set((s) => ({ ...s, failNextPackaging: false }))
      return true
    },
    reset() {
      settings.set(DEFAULT_DEMO_SETTINGS)
      removeKeysWithPrefix(storage, 'demo:')
      removeKeysWithPrefix(storage, 'mock:')
      network.set({ down: false })
      fileVersion = 0
    },
  }
}
