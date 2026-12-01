import { expect, test } from '@playwright/test'
import { demoControls, setSpeed } from './helpers/demo'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
})

test('starts collapsed: bottom left on desktop, in the header on phones', async ({ page }, testInfo) => {
  const trigger = page.getByRole('button', { name: 'Demo controls' })
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('region', { name: /^Demo controls/ })).toHaveCount(0)
  const button = await trigger.boundingBox()
  const header = await page.getByRole('banner').boundingBox()
  const viewport = page.viewportSize()
  if (!button || !header || !viewport) throw new Error('no layout')

  if (testInfo.project.name === 'desktop-chrome') {
    expect(button.x).toBeLessThan(40)
    expect(viewport.height - (button.y + button.height)).toBeLessThan(40)
  } else {
    expect(button.y).toBeGreaterThanOrEqual(header.y)
    expect(button.y + button.height).toBeLessThanOrEqual(header.y + header.height)
  }
})

test('the panel says what it is and is set apart with a dashed outline', async ({ page }) => {
  const panel = await demoControls(page)
  await expect(panel.getByRole('heading', { name: 'Demo controls — simulates server and network behaviour' })).toBeVisible()
  await expect(panel.locator(':scope > div').first()).toHaveCSS('border-top-style', 'dashed')
})

test('settings survive a reload, and Reset demo restores the defaults', async ({ page }) => {
  await setSpeed(page, 'Download speed', 'Slow')
  await page.reload()
  const speed = (await demoControls(page)).getByRole('radiogroup', { name: 'Download speed' })
  await expect(speed.getByRole('radio', { name: 'Slow' })).toHaveAttribute('aria-checked', 'true')

  // Reset demo reloads the page: wait for that load, or the checks below could still read the old page.
  const reloaded = page.waitForEvent('load')
  await (await demoControls(page)).getByRole('button', { name: 'Reset demo' }).click()
  await reloaded
  await expect(page.getByRole('heading', { level: 1, name: 'Wrenmoor Sofa' })).toBeVisible()
  const reset = (await demoControls(page)).getByRole('radiogroup', { name: 'Download speed' })
  await expect(reset.getByRole('radio', { name: 'Normal' })).toHaveAttribute('aria-checked', 'true')
})
