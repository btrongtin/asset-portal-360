import { expect, type Request, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('shows the first frame quickly and becomes interactive', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toBeVisible()
  await expect(viewer).toHaveAttribute('data-drawn-src', /\/frame-00\.webp$/)
  await expect(viewer).toHaveAttribute('aria-valuenow', '0')
})

test('dragging right 200px turns back through the frames', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('data-drawn-src', /frame-00/)
  const box = await viewer.boundingBox()
  if (!box) throw new Error('viewer has no box')

  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 100, y)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, y, { steps: 10 })

  // A full viewer width is one turn, and dragging right walks the frames backwards
  // (frame i shows the sofa turned −i·5°), so the front follows the hand.
  const frames = Math.round((200 / box.width) * 72)
  const expected = ((72 - frames) % 72) * 5
  // Checked before release: inertia keeps turning afterwards.
  await expect(viewer).toHaveAttribute('aria-valuenow', String(expected))
  await page.mouse.up()
})

test('arrow keys rotate in 5 degree steps', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await viewer.focus()

  await page.keyboard.press('ArrowRight')
  await expect(viewer).toHaveAttribute('aria-valuenow', '5')
  await expect(viewer).toHaveAttribute('aria-valuetext', '5°')

  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(viewer).toHaveAttribute('aria-valuenow', '355')
})

test('shows a focus ring that is not clipped by the stage', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await viewer.focus()

  await expect(viewer).toHaveCSS('outline-style', 'solid')
  // The stage clips overflow, so the ring has to be drawn inside the canvas.
  const outside = await viewer.evaluate((el) => {
    const style = getComputedStyle(el)
    return parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth)
  })
  expect(outside).toBeLessThanOrEqual(0)
})

test('keeps vertical page scroll on touch at 1x', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveCSS('touch-action', 'pan-y')
})

test('explains a failed image load and recovers on retry', async ({ page }) => {
  test.slow() // every frame retries twice with backoff before the viewer gives up
  await page.route('**/frame-*.webp', (route) => route.abort())
  await page.reload()

  const alert = page.getByRole('alert')
  await expect(alert).toContainText("Couldn't load the images.", { timeout: 40_000 })

  await page.unroute('**/frame-*.webp')
  await alert.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })).toHaveAttribute('data-drawn-src', /frame-00/)
  await expect(alert).toBeHidden()
})

test('hides the progress once every frame has loaded', async ({ page }) => {
  const frames = new Set<string>()
  page.on('response', (response) => {
    if (response.ok() && /\/800\/frame-\d+\.webp$/.test(response.url())) frames.add(response.url())
  })
  await page.reload()
  await expect(page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })).toHaveAttribute('data-drawn-src', /frame-00/)

  await expect.poll(() => frames.size, { timeout: 15_000 }).toBe(72)
  await expect(page.getByRole('progressbar', { name: 'Loading frames' })).toBeHidden()
  await expect(page.getByText(/Loading \d+\/72/)).toBeHidden()
})

test('zoom button loads the sharp frame and switches to panning', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('data-drawn-src', /frame-00/)

  await page.getByRole('button', { name: 'Zoom in' }).click()

  await expect(viewer).toHaveAttribute('data-scale', '1.5')
  await expect(viewer).toHaveAttribute('data-drawn-src', /\/1600\/frame-00\.webp$/)
  await expect(viewer).toHaveCSS('touch-action', 'none')

  await page.getByRole('button', { name: 'Zoom out' }).click()
  await expect(viewer).toHaveAttribute('data-scale', '1')
  await expect(viewer).toHaveCSS('touch-action', 'pan-y')
  await expect(page.getByRole('button', { name: 'Zoom out' })).toBeDisabled()
})

test('pinch with two touch pointers zooms in', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('data-drawn-src', /frame-00/)

  await viewer.evaluate((canvas) => {
    const rect = canvas.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    const fire = (type: string, pointerId: number, clientX: number) =>
      canvas.dispatchEvent(
        new PointerEvent(type, { pointerId, pointerType: 'touch', isPrimary: pointerId === 1, clientX, clientY: y, bubbles: true, cancelable: true }),
      )
    // Fingers 100 px apart spread to 200 px.
    fire('pointerdown', 1, x - 50)
    fire('pointerdown', 2, x + 50)
    fire('pointermove', 2, x + 100)
    fire('pointermove', 1, x - 100)
    fire('pointerup', 1, x - 100)
    fire('pointerup', 2, x + 100)
  })

  await expect.poll(async () => Number(await viewer.getAttribute('data-scale'))).toBeCloseTo(2)
  await expect(viewer).toHaveAttribute('aria-valuenow', '0')
})

/**
 * Alpha of the canvas at the four inner edges of where the 16:10 image sits. The frames are
 * opaque, so 255 everywhere means the zoomed view stays inside the image; a view panned past
 * an edge leaves that side of the image box transparent.
 */
function imageEdgeAlpha(canvas: HTMLCanvasElement): number[] {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('no 2d context')
  const fit = Math.min(canvas.width / 1600, canvas.height / 1000)
  const [w, h] = [1600 * fit, 1000 * fit]
  const [x, y] = [(canvas.width - w) / 2, (canvas.height - h) / 2]
  const inset = 3
  return [
    [x + w - inset, y + h / 2],
    [x + inset, y + h / 2],
    [x + w / 2, y + inset],
    [x + w / 2, y + h - inset],
  ].map(([px, py]) => context.getImageData(Math.floor(px), Math.floor(py), 1, 1).data[3])
}

test('keeps zoom and clamps after viewport resize', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('data-drawn-src', /frame-00/)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(viewer).toHaveAttribute('data-scale', '2.25')
  // Pan towards the right edge, much further than the image goes.
  await viewer.evaluate((canvas) => {
    const rect = canvas.getBoundingClientRect()
    const y = rect.top + rect.height / 2
    const fire = (type: string, clientX: number) =>
      canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX, clientY: y, bubbles: true }))
    fire('pointerdown', rect.right - 10)
    fire('pointermove', rect.left - 2 * rect.width)
    fire('pointerup', rect.left - 2 * rect.width)
  })
  await expect(viewer).toHaveAttribute('data-drawn-src', /\/1600\/frame-00\.webp$/)
  // The pan is painted on the next animation frame: read the canvas after it.
  await viewer.evaluate(() => new Promise(requestAnimationFrame))
  expect(await viewer.evaluate(imageEdgeAlpha)).toEqual([255, 255, 255, 255])

  await page.setViewportSize({ width: 390, height: 844 })

  await expect
    .poll(() => viewer.evaluate((canvas: HTMLCanvasElement) => canvas.width > 0 && canvas.width <= 2 * canvas.clientWidth))
    .toBe(true)
  await expect.poll(() => viewer.evaluate((canvas: HTMLCanvasElement) => canvas.clientWidth)).toBeLessThan(390)
  await expect(viewer).toHaveAttribute('data-scale', '2.25')
  await expect(viewer).toHaveAttribute('data-drawn-src', /\/1600\/frame-00\.webp$/)
  // Redrawn at the new size, the zoomed view still lies inside the image.
  expect(await viewer.evaluate(imageEdgeAlpha)).toEqual([255, 255, 255, 255])
})

test('desktop retina upgrades to 1600px after idle', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chrome', 'needs a canvas wider than 800 device px')
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('data-drawn-src', /frame-00/)
  const box = await viewer.boundingBox()
  if (!box) throw new Error('viewer has no box')

  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 100, y)
  await page.mouse.down()
  await page.mouse.move(box.x + 160, y, { steps: 4 })
  await expect(viewer).toHaveAttribute('data-drawn-src', /\/800\//)

  // Held still with the button down: the 1600px frame replaces it once the idle time has passed.
  await expect(viewer).toHaveAttribute('data-drawn-src', /\/1600\//)
  await page.mouse.up()
})

test('a phone at 1x never downloads 1600px frames', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'iphone-webkit', 'phone canvas is narrower than 800 device px')
  const hires: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/1600/')) hires.push(request.url())
  })
  await page.reload()
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('data-drawn-src', /frame-00/)
  await viewer.focus()
  await page.keyboard.press('ArrowRight')
  await expect(viewer).toHaveAttribute('aria-valuenow', '5')

  // Nothing to wait for: proving that no request follows needs a window past the 200 ms idle time.
  await page.waitForTimeout(600)
  expect(hires).toEqual([])
})

test('the wheel zooms the viewer, and scrolls the page once there is nothing left to zoom out', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chrome', 'needs a mouse wheel')
  await page.setViewportSize({ width: 1280, height: 480 })
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('data-drawn-src', /frame-00/)
  const box = await viewer.boundingBox()
  if (!box) throw new Error('viewer has no box')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3)
  const scrollY = () => page.evaluate(() => window.scrollY)

  await page.mouse.wheel(0, -300)
  // Chrome reports deltaY in CSS px (300 device px at DPR 2 → 150), so only check that it zoomed in.
  await expect.poll(async () => Number(await viewer.getAttribute('data-scale'))).toBeGreaterThan(1)
  expect(await scrollY()).toBe(0)

  // Zooming back out is the viewer's job…
  await page.mouse.wheel(0, 3000)
  await expect(viewer).toHaveAttribute('data-scale', '1')
  expect(await scrollY()).toBe(0)

  // …but at 1× there is nothing left to zoom out, so the page scrolls instead of sticking.
  await page.mouse.wheel(0, 200)
  await expect.poll(scrollY).toBeGreaterThan(0)
})

test('rapid variant switching ends on the last choice', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  // Frame requests sent and not yet answered (the mock fetches frames from the host).
  const inFlight = new Set<Request>()
  page.on('request', (request) => void (request.url().includes('/frame-') && inFlight.add(request)))
  page.on('requestfinished', (request) => void inFlight.delete(request))
  page.on('requestfailed', (request) => void inFlight.delete(request))
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  // 800 or, once the idle sharpening has run (desktop at DPR 2), 1600.
  await expect(viewer).toHaveAttribute('data-drawn-src', /\/stone\/(800|1600)\/frame-00/)
  const colours = page.getByRole('radiogroup', { name: 'Colour' })

  for (let i = 0; i < 10; i++) {
    await colours.getByRole('radio', { name: i % 2 === 0 ? 'Stone' : 'Fjord' }).click()
  }

  await expect(colours.getByRole('radio', { name: 'Fjord' })).toHaveAttribute('aria-checked', 'true')
  await expect(viewer).toHaveAttribute('data-drawn-src', /\/fjord\//)
  // Every Stone frame request of the earlier switches has landed (or failed) by now…
  const stoneInFlight = () => [...inFlight].map((request) => request.url()).filter((url) => url.includes('/stone/'))
  await expect.poll(stoneInFlight, { timeout: 15_000 }).toEqual([])
  await viewer.evaluate(() => new Promise(requestAnimationFrame))
  // …and none of them was drawn.
  await expect(viewer).toHaveAttribute('data-drawn-src', /\/fjord\//)
  expect(errors).toEqual([])
})

test('switching colour keeps the angle and the zoom', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('data-drawn-src', /frame-00/)
  await viewer.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.getByRole('button', { name: 'Zoom in' }).click()

  await page.getByRole('radio', { name: 'Fjord' }).click()

  await expect(viewer).toHaveAttribute('aria-valuenow', '10')
  await expect(viewer).toHaveAttribute('data-scale', '1.5')
  await expect(viewer).toHaveAttribute('data-drawn-src', /\/fjord\/1600\/frame-02\.webp$/)
})

test('keyboard focus stays on Zoom out when it reaches 1x', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('data-drawn-src', /frame-00/)
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const zoomOut = page.getByRole('button', { name: 'Zoom out' })
  await zoomOut.focus()

  await page.keyboard.press('Enter')
  await expect(viewer).toHaveAttribute('data-scale', '1')
  await page.keyboard.press('Enter')

  await expect(zoomOut).toBeFocused()
  await expect(zoomOut).toBeDisabled()
  await expect(viewer).toHaveAttribute('data-scale', '1')
})
