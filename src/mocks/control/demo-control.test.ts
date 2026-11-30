import { expect, test } from 'vitest'
import { createMemoryStorage } from '@/shared/lib/storage'
import { createDemoControl, DEFAULT_DEMO_SETTINGS } from './demo-control'

test('starts with the default settings and the network up', () => {
  const control = createDemoControl(createMemoryStorage())
  expect(control.settings.get()).toEqual(DEFAULT_DEMO_SETTINGS)
  expect(DEFAULT_DEMO_SETTINGS).toMatchObject({ downloadSpeed: 'normal', packagingSpeed: 'normal' })
  expect(control.network.get()).toEqual({ down: false })
})

test('settings survive a new control on the same storage (a reload)', () => {
  const storage = createMemoryStorage()
  createDemoControl(storage).settings.set((s) => ({ ...s, packagingSpeed: 'slow', ignoreRange: true }))

  expect(createDemoControl(storage).settings.get()).toMatchObject({ packagingSpeed: 'slow', ignoreRange: true })
})

test('broken stored settings fall back to the defaults', () => {
  const storage = createMemoryStorage()
  storage.setItem('demo:settings', '{"downloadSpeed":"warp","failNextPackaging":"yes"}')
  expect(createDemoControl(storage).settings.get()).toEqual(DEFAULT_DEMO_SETTINGS)
})

test('settings saved before "file changes mid-download" existed keep their values', () => {
  const storage = createMemoryStorage()
  storage.setItem(
    'demo:settings',
    '{"downloadSpeed":"slow","packagingSpeed":"fast","failNextPackaging":false,"ignoreRange":true,"failSomeFrames":false}',
  )
  expect(createDemoControl(storage).settings.get()).toEqual({
    downloadSpeed: 'slow',
    packagingSpeed: 'fast',
    failNextPackaging: false,
    ignoreRange: true,
    failSomeFrames: false,
    fileChangesMidDownload: false,
    failFileRequests: false,
  })
})

test('the network state is not persisted', () => {
  const storage = createMemoryStorage()
  createDemoControl(storage).dropNetwork()
  expect(createDemoControl(storage).network.get()).toEqual({ down: false })
})

test('dropNetwork and restoreNetwork flip the simulated network', () => {
  const control = createDemoControl(createMemoryStorage())
  control.dropNetwork()
  expect(control.network.get().down).toBe(true)
  control.restoreNetwork()
  expect(control.network.get().down).toBe(false)
})

test('consumeFailNextPackaging is true exactly once', () => {
  const control = createDemoControl(createMemoryStorage())
  control.settings.set((s) => ({ ...s, failNextPackaging: true }))

  expect(control.consumeFailNextPackaging()).toBe(true)
  expect(control.consumeFailNextPackaging()).toBe(false)
  expect(control.settings.get().failNextPackaging).toBe(false)
})

test('bumpFileVersion changes the file version', () => {
  const control = createDemoControl(createMemoryStorage())
  const before = control.fileVersion
  control.bumpFileVersion()
  expect(control.fileVersion).toBe(before + 1)
})

test('reset clears demo and mock keys and restores the defaults', () => {
  const storage = createMemoryStorage()
  storage.setItem('mock:jobs', '{}')
  storage.setItem('mock:idempotency', '{}')
  storage.setItem('portal:active-export', 'keep')
  const control = createDemoControl(storage)
  control.settings.set((s) => ({ ...s, downloadSpeed: 'fast' }))
  control.dropNetwork()
  control.bumpFileVersion()

  control.reset()

  expect(storage.getItem('mock:jobs')).toBeNull()
  expect(storage.getItem('mock:idempotency')).toBeNull()
  expect(storage.getItem('demo:settings')).toBeNull()
  expect(storage.getItem('portal:active-export')).toBe('keep')
  expect(control.settings.get()).toEqual(DEFAULT_DEMO_SETTINGS)
  expect(control.network.get().down).toBe(false)
  expect(control.fileVersion).toBe(0)
})

test('packaging and download speeds follow the spec', async () => {
  const { DOWNLOAD_BYTES_PER_SECOND, PACKAGING_MS_PER_IMAGE } = await import('./demo-control')
  expect(DOWNLOAD_BYTES_PER_SECOND).toEqual({ slow: 500_000, normal: 2_000_000, fast: 10_000_000 })
  expect(PACKAGING_MS_PER_IMAGE).toEqual({ slow: 200, normal: 60, fast: 15 })
})
