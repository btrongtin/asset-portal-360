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

test('keeps vertical page scroll on touch at 1x', async ({ page }) => {
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveCSS('touch-action', 'pan-y')
})

test('hides the progress once every frame has loaded', async ({ page }) => {
  await expect(page.getByRole('progressbar', { name: 'Loading frames' })).toBeHidden({ timeout: 15_000 })
  await expect(page.getByText(/Loading \d+\/72/)).toBeHidden()
})
