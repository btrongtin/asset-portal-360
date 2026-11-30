import { expect, type Page, test } from '@playwright/test'

const ESTIMATE = /^144 images, about \d+(\.\d)? MB$/

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

async function openExportDialog(page: Page) {
  await page.getByRole('button', { name: 'Export images' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export images' })
  await expect(dialog).toBeVisible()
  return dialog
}

async function storedJobCount(page: Page): Promise<number> {
  return page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('mock:jobs') ?? '{}') as object).length)
}

test('shows an estimate from the API', async ({ page }) => {
  const dialog = await openExportDialog(page)
  await expect(dialog.getByText(ESTIMATE)).toBeVisible()
})

test('the estimate follows the chosen colours and format', async ({ page }) => {
  const dialog = await openExportDialog(page)
  const estimate = dialog.getByText(ESTIMATE)
  await expect(estimate).toBeVisible()

  await dialog.getByRole('checkbox', { name: 'Fjord' }).click()
  await expect(dialog.getByText(/^72 images, about \d+(\.\d)? MB$/)).toBeVisible()

  await dialog.getByRole('radio', { name: 'Print — PNG originals (demo data)' }).click()
  await expect(dialog.getByText('72 images, about 40.3 MB')).toBeVisible()
})

test('double-clicking Export creates a single job', async ({ page }) => {
  const dialog = await openExportDialog(page)
  await expect(dialog.getByText(ESTIMATE)).toBeVisible()

  await dialog.getByRole('button', { name: 'Export', exact: true }).dblclick()

  await expect(dialog).toBeHidden()
  expect(await storedJobCount(page)).toBe(1)
  const active = await page.evaluate(() => JSON.parse(localStorage.getItem('portal:active-export') ?? 'null') as unknown)
  expect(active).toMatchObject({
    request: { productId: 'wrenmoor-sofa', variantIds: ['stone', 'fjord'], preset: 'web-1600' },
    downloading: false,
  })
})

test('Export is disabled with no variant selected', async ({ page }) => {
  const dialog = await openExportDialog(page)
  await dialog.getByRole('checkbox', { name: 'Stone' }).click()
  await dialog.getByRole('checkbox', { name: 'Fjord' }).click()

  await expect(dialog.getByRole('button', { name: 'Export', exact: true })).toBeDisabled()
  await expect(dialog.getByText('Choose at least one colour.')).toBeVisible()
})

test('Cancel closes without creating a job', async ({ page }) => {
  const dialog = await openExportDialog(page)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toBeHidden()
  expect(await storedJobCount(page)).toBe(0)
})

test('uses a centred dialog on desktop', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chrome', 'desktop layout')
  const dialog = await openExportDialog(page)
  const box = await dialog.boundingBox()
  const viewport = page.viewportSize()
  if (!box || !viewport) throw new Error('no layout')
  expect(Math.abs(box.y + box.height / 2 - viewport.height / 2)).toBeLessThan(4)
})

test('uses a drawer on mobile', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'iphone-webkit', 'phone layout')
  const dialog = await openExportDialog(page)
  // Wait for the slide-up to settle before measuring.
  await expect(async () => {
    const box = await dialog.boundingBox()
    const viewport = page.viewportSize()
    if (!box || !viewport) throw new Error('no layout')
    expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThan(2)
    expect(box.width).toBeCloseTo(viewport.width, 0)
  }).toPass()
})

// --- Progress tray (packaging) ---

const PREPARING = /^Preparing (\d+)\/144 images$/

async function setDemoSettings(page: Page, settings: Record<string, unknown>) {
  await page.evaluate((value) => {
    const defaults = {
      downloadSpeed: 'normal',
      packagingSpeed: 'normal',
      failNextPackaging: false,
      ignoreRange: false,
      failSomeFrames: false,
    }
    localStorage.setItem('demo:settings', JSON.stringify({ ...defaults, ...value }))
  }, settings)
  // Demo settings are read when the page starts.
  await page.reload()
}

async function startExport(page: Page) {
  const dialog = await openExportDialog(page)
  await expect(dialog.getByText(ESTIMATE)).toBeVisible()
  await dialog.getByRole('button', { name: 'Export', exact: true }).click()
  await expect(dialog).toBeHidden()
  return page.getByRole('region', { name: 'Export progress' })
}

async function preparedCount(page: Page): Promise<number> {
  const text = await page.getByRole('region', { name: 'Export progress' }).getByText(PREPARING).textContent()
  return Number(PREPARING.exec(text ?? '')?.[1])
}

test('tray shows packaging progress without blocking the viewer', async ({ page }) => {
  await setDemoSettings(page, { packagingSpeed: 'slow' })
  const tray = await startExport(page)
  await expect(tray.getByText(PREPARING)).toBeVisible()
  await expect(tray.getByRole('progressbar')).toBeVisible()

  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })
  await expect(viewer).toHaveAttribute('aria-valuenow', '0')
  const box = await viewer.boundingBox()
  if (!box) throw new Error('viewer has no box')
  const y = box.y + box.height / 2
  await page.mouse.move(box.x + 100, y)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, y, { steps: 10 })
  await page.mouse.up()
  await expect(viewer).not.toHaveAttribute('aria-valuenow', '0')
})

test('Export images waits until the current export is done', async ({ page }) => {
  await setDemoSettings(page, { packagingSpeed: 'slow' })
  const tray = await startExport(page)
  await expect(tray.getByText(PREPARING)).toBeVisible()
  const trigger = page.getByRole('button', { name: 'Export images' })
  // aria-disabled, not disabled: it keeps keyboard focus and explains itself.
  await expect(trigger).toHaveAttribute('aria-disabled', 'true')
  await expect(trigger).toHaveAccessibleDescription('You can start another export when this one finishes.')
  // Playwright waits for aria-disabled controls to enable; a person can still press it.
  await trigger.click({ force: true })
  await expect(page.getByRole('dialog')).toBeHidden()

  await tray.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('status')).toHaveText('Export cancelled.')
  await expect(trigger).not.toHaveAttribute('aria-disabled', 'true')
})

test('keyboard focus stays on Export images through the export', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chrome', 'keyboard flow')
  await setDemoSettings(page, { packagingSpeed: 'slow' })
  const trigger = page.getByRole('button', { name: 'Export images' })
  await trigger.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Export images' })
  await expect(dialog.getByText(ESTIMATE)).toBeVisible()
  await dialog.getByRole('button', { name: 'Export', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()

  const tray = page.getByRole('region', { name: 'Export progress' })
  await tray.getByRole('button', { name: 'Cancel' }).click()
  await tray.getByRole('button', { name: 'Close' }).focus()
  await page.keyboard.press('Enter')
  await expect(tray).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('the status line exists before the tray appears, so its first message is announced', async ({ page }) => {
  await setDemoSettings(page, { packagingSpeed: 'slow' })
  const status = page.getByRole('status')
  await expect(status).toHaveText('')
  await status.evaluate((element) => element.setAttribute('data-probe', 'before'))

  await startExport(page)

  await expect(status).toHaveText('Preparing images.')
  await expect(status).toHaveAttribute('data-probe', 'before')
})

test('the dialog fits a short viewport such as a phone on its side', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chrome', 'viewport size is set by hand')
  await page.setViewportSize({ width: 844, height: 340 })
  const dialog = await openExportDialog(page)
  await expect(dialog.getByText(ESTIMATE)).toBeVisible()

  await expect(dialog.getByRole('heading', { name: 'Export images' })).toBeInViewport()
  const exportButton = dialog.getByRole('button', { name: 'Export', exact: true })
  await expect(exportButton).toBeInViewport()
  await exportButton.click()
  await expect(dialog).toBeHidden()
})

test('choices survive switching between dialog and drawer', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop-chrome', 'viewport size is set by hand')
  const dialog = await openExportDialog(page)
  await dialog.getByRole('checkbox', { name: 'Fjord' }).click()
  await dialog.getByRole('radio', { name: 'Web — WebP 800px' }).click()

  // Rotating a tablet or phone crosses the 768px breakpoint.
  await page.setViewportSize({ width: 390, height: 800 })

  const drawer = page.getByRole('dialog', { name: 'Export images' })
  await expect(drawer.getByRole('checkbox', { name: 'Fjord' })).not.toBeChecked()
  await expect(drawer.getByRole('checkbox', { name: 'Stone' })).toBeChecked()
  await expect(drawer.getByRole('radio', { name: 'Web — WebP 800px' })).toBeChecked()
})

test('cancel stops the job', async ({ page }) => {
  await setDemoSettings(page, { packagingSpeed: 'slow' })
  const tray = await startExport(page)
  await expect(tray.getByText(PREPARING)).toBeVisible()

  await tray.getByRole('button', { name: 'Cancel' }).click()

  await expect(page.getByRole('status')).toHaveText('Export cancelled.')
  const cancelledAt = await page.evaluate(() => {
    const jobs = JSON.parse(localStorage.getItem('mock:jobs') ?? '{}') as Record<string, { cancelledAt: number | null }>
    return Object.values(jobs)[0]?.cancelledAt
  })
  expect(cancelledAt).toEqual(expect.any(Number))

  await tray.getByRole('button', { name: 'Close' }).click()
  await expect(tray).toBeHidden()
  expect(await page.evaluate(() => localStorage.getItem('portal:active-export'))).toBeNull()
})

test('tray survives a reload', async ({ page }) => {
  await setDemoSettings(page, { packagingSpeed: 'slow' })
  const tray = await startExport(page)
  await expect(tray.getByText(/^Preparing ([1-9]\d*)\/144 images$/)).toBeVisible()
  const before = await preparedCount(page)

  await page.reload()

  await expect(page.getByRole('region', { name: 'Export progress' }).getByText(PREPARING)).toBeVisible()
  expect(await preparedCount(page)).toBeGreaterThanOrEqual(before)
})

test('packaging failure offers Retry', async ({ page }) => {
  await setDemoSettings(page, { packagingSpeed: 'fast', failNextPackaging: true })
  const tray = await startExport(page)

  await expect(page.getByRole('status')).toHaveText("Couldn't package the images (server error).")
  await tray.getByRole('button', { name: 'Retry' }).click()

  await expect(tray.getByRole('button', { name: /^Download \(\d+(\.\d)? MB\)$/ })).toBeVisible({ timeout: 15_000 })
  expect(await storedJobCount(page)).toBe(2)
})

test('tray sits in the corner on desktop and along the bottom on phones', async ({ page }, testInfo) => {
  await setDemoSettings(page, { packagingSpeed: 'slow' })
  const tray = await startExport(page)
  await expect(tray.getByText(PREPARING)).toBeVisible()
  const box = await tray.boundingBox()
  const viewport = page.viewportSize()
  if (!box || !viewport) throw new Error('no layout')

  expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThan(testInfo.project.name === 'desktop-chrome' ? 40 : 2)
  if (testInfo.project.name === 'desktop-chrome') {
    expect(box.width).toBeLessThan(viewport.width / 2)
    expect(box.x + box.width).toBeGreaterThan(viewport.width - 40)
  } else {
    expect(box.width).toBeCloseTo(viewport.width, 0)
  }
})
