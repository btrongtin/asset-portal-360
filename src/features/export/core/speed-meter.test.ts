import { expect, test } from 'vitest'
import { createSpeedMeter } from './speed-meter'

/** Adds `bytes` every `stepMs` from t = 0 to `untilMs`. */
function feed(meter: ReturnType<typeof createSpeedMeter>, bytes: number, stepMs: number, untilMs: number, fromMs = 0) {
  for (let t = fromMs; t <= untilMs; t += stepMs) meter.add(bytes, t)
}

test('2 MB over one second reads about 2 MB/s', () => {
  const meter = createSpeedMeter()
  feed(meter, 200_000, 100, 1000)
  expect(meter.bytesPerSecond()).toBeCloseTo(2_000_000, -3)
})

test('says nothing until it has seen a second of data', () => {
  const meter = createSpeedMeter()
  expect(meter.bytesPerSecond()).toBeNull()
  meter.add(65_536, 0)
  expect(meter.bytesPerSecond()).toBeNull()
  feed(meter, 65_536, 100, 900, 100)
  expect(meter.bytesPerSecond()).toBeNull()
  meter.add(65_536, 1000)
  expect(meter.bytesPerSecond()).not.toBeNull()
})

test('follows a speed change within the window', () => {
  const meter = createSpeedMeter(3000)
  feed(meter, 50_000, 100, 5000) // 0.5 MB/s
  feed(meter, 1_000_000, 100, 9000, 5100) // 10 MB/s
  expect(meter.bytesPerSecond()).toBeCloseTo(10_000_000, -4)
})

test('reset forgets what it measured', () => {
  const meter = createSpeedMeter()
  feed(meter, 200_000, 100, 1000)
  meter.reset()
  expect(meter.bytesPerSecond()).toBeNull()
  meter.add(1, 5000)
  expect(meter.bytesPerSecond()).toBeNull()
})
