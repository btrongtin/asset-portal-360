import { expect, test } from 'vitest'
import { buildPreloadOrder } from './preload-order'

test('loads every 8th frame first, starting at frame 0', () => {
  const order = buildPreloadOrder(72)
  expect(order.slice(0, 9)).toEqual([0, 8, 16, 24, 32, 40, 48, 56, 64])
})

test('then fills in every 4th, every 2nd and finally every frame', () => {
  const order = buildPreloadOrder(72)
  expect(order.slice(9, 18)).toEqual([4, 12, 20, 28, 36, 44, 52, 60, 68])
  expect(order.slice(18, 36).every((i) => i % 2 === 0)).toBe(true)
  expect(order.slice(36).every((i) => i % 2 === 1)).toBe(true)
})

test('lists every frame exactly once', () => {
  const order = buildPreloadOrder(72)
  expect(order).toHaveLength(72)
  expect(new Set(order).size).toBe(72)
})

test('works for frame counts other than 72', () => {
  expect(buildPreloadOrder(36).slice(0, 5)).toEqual([0, 8, 16, 24, 32])
  const order = buildPreloadOrder(30)
  expect(order).toHaveLength(30)
  expect(new Set(order).size).toBe(30)
})

test('can start from another frame and wraps around', () => {
  expect(buildPreloadOrder(72, 70).slice(0, 3)).toEqual([70, 6, 14])
  expect(new Set(buildPreloadOrder(72, 70)).size).toBe(72)
})
