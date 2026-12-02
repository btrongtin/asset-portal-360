import type { Locator, Page } from 'playwright'
import type { Box } from '../shared/timeline.ts'
import { dragPath, type Point } from './human-drag.ts'

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Reads until `done` accepts the value. Fails after `timeoutMs`, naming `what` it waited for: a
 * locator's own timeout never fires while the element exists, so polling a value needs its own.
 */
export async function pollUntil<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  { what, timeoutMs = 15_000, everyMs = 50 }: { what: string; timeoutMs?: number; everyMs?: number },
): Promise<T> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const value = await read()
    if (done(value)) return value
    if (Date.now() > deadline) throw new Error(`${what} did not happen within ${timeoutMs} ms`)
    await sleep(everyMs)
  }
}

/** Drags along a hand-paced path, keeping to its timing on the wall clock. */
export async function humanDrag(page: Page, from: Point, to: Point, durationMs: number): Promise<void> {
  const start = Date.now()
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (const point of dragPath(from, to, durationMs).slice(1)) {
    const wait = start + point.atMs - Date.now()
    if (wait > 0) await sleep(wait)
    await page.mouse.move(point.x, point.y)
  }
  await page.mouse.up()
}

export async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox()
  if (!box) throw new Error(`${locator.toString()} is not on screen`)
  return box
}

/** The smallest box around all the given ones. */
export function unionBox(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x))
  const y = Math.min(...boxes.map((box) => box.y))
  const right = Math.max(...boxes.map((box) => box.x + box.width))
  const bottom = Math.max(...boxes.map((box) => box.y + box.height))
  return { x, y, width: right - x, height: bottom - y }
}

/** The part of `box` inside `bounds`, e.g. the visible part of a row in a container that scrolls sideways. */
export function clipBox(box: Box, bounds: Box): Box {
  const x = Math.max(box.x, bounds.x)
  const y = Math.max(box.y, bounds.y)
  const right = Math.min(box.x + box.width, bounds.x + bounds.width)
  const bottom = Math.min(box.y + box.height, bounds.y + bounds.height)
  return { x, y, width: Math.max(0, right - x), height: Math.max(0, bottom - y) }
}

/** Resolves once `read()` returns the same value for `quietMs` (e.g. inertia has stopped). */
export async function waitUntilStill(read: () => Promise<unknown>, quietMs = 400, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let last = await read()
  let since = Date.now()
  while (Date.now() - since < quietMs) {
    if (Date.now() > deadline) throw new Error('still moving after the timeout')
    await sleep(50)
    const now = await read()
    if (now !== last) {
      last = now
      since = Date.now()
    }
  }
}
