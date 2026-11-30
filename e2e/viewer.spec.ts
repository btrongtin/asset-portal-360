import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('shows the first frame quickly and becomes interactive', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toBeVisible()
  await expect(viewer).toHaveAttribute('data-drawn-src', /\/frame-00\.webp$/)
  await expect(viewer).toHaveAttribute('aria-valuenow', '0')
})

test('dragging rotates the product', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('data-drawn-src', /frame-00/)
  const box = await viewer.boundingBox()
  if (!box) throw new Error('viewer has no box')

  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 100, y)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, y, { steps: 10 })
  await page.mouse.up()

  await expect(viewer).not.toHaveAttribute('aria-valuenow', '0')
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
