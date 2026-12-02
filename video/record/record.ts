/**
 * The scripted take for the demo video: drives the app like a person would, records the screen,
 * and writes down when each step happened and where its element sat (public/timeline.json).
 *
 * Needs the app served first, from the repo root: `npm run build && npm run preview -- --port 4174 --strictPort`.
 */
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium, type Locator, type Page } from 'playwright'
import { createTimeline, type TimelineRecorder } from '../shared/timeline.ts'
import { boxOf, clipBox, humanDrag, pollUntil, sleep, unionBox, waitUntilStill } from './browser.ts'
import { installCursor } from './cursor.ts'
import { resumeProblem } from './resume-check.ts'

const APP_URL = process.env.DEMO_URL ?? 'http://localhost:4174'
const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url))
const TAKE = `${PUBLIC_DIR}take.webm`
const TIMELINE = `${PUBLIC_DIR}timeline.json`
const SIZE = { width: 1920, height: 1080 }
/** Where the script stops the download (the caption uses the percent the tray shows). */
const DROP_AT_PERCENT = 63

/** Waits until the canvas has drawn a frame whose URL contains `part`. */
async function waitForDrawn(page: Page, part: string): Promise<void> {
  await page.waitForFunction(
    (expected) => document.querySelector<HTMLCanvasElement>('canvas')?.dataset.drawnSrc?.includes(expected) ?? false,
    part,
  )
}

/** The bar's percent; NaN once the bar is gone (the download finished) or says nothing. */
async function valueNow(bar: Locator): Promise<number> {
  const value = await bar.getAttribute('aria-valuenow', { timeout: 200 }).catch(() => null)
  return value === null ? Number.NaN : Number(value)
}

async function prepare(page: Page, viewer: Locator): Promise<void> {
  await page.goto(APP_URL)
  await waitForDrawn(page, '/frame-')
  await page.getByRole('progressbar', { name: 'Loading frames' }).waitFor({ state: 'detached' })

  const trigger = page.getByRole('button', { name: 'Demo controls' })
  await trigger.click()
  const panel = page.getByRole('region', { name: /^Demo controls/ })
  await panel.getByRole('radiogroup', { name: 'Packaging speed' }).getByRole('radio', { name: 'Fast' }).click()
  await trigger.click()
  await panel.waitFor({ state: 'hidden' })
  await viewer.waitFor()
}

async function act(page: Page, viewer: Locator, timeline: TimelineRecorder, step: (name: string) => void): Promise<void> {
  const angle = () => viewer.getAttribute('aria-valuenow')
  const stage = await boxOf(viewer)
  const midY = stage.y + stage.height / 2
  const at = (fraction: number) => ({ x: stage.x + stage.width * fraction, y: midY })

  step('hook-start')
  timeline.mark('hook-start', { box: stage })
  await humanDrag(page, at(0.02), at(0.98), 2400)
  // Marked on release, so the title scene holds the turn without speeding it up.
  timeline.mark('hook-end', { box: stage })
  await waitUntilStill(angle)

  step('drag-start')
  timeline.mark('drag-start', { box: stage })
  await humanDrag(page, at(0.7), at(0.3), 1200)
  await sleep(800)
  const zoomIn = page.getByRole('button', { name: 'Zoom in' })
  await zoomIn.click()
  await zoomIn.click()

  step('zoom-sharp')
  await waitForDrawn(page, '/1600/')
  timeline.mark('zoom-sharp', { box: stage })
  await sleep(1500)
  const zoomOut = page.getByRole('button', { name: 'Zoom out' })
  await zoomOut.click()
  await zoomOut.click()
  await page.getByRole('radio', { name: 'Fjord' }).click()

  step('colour-done')
  await waitForDrawn(page, '/fjord/')
  // A short turn in the new colour, so the switch reads as a different image set, not a tint.
  await humanDrag(page, at(0.35), at(0.6), 1800)
  await waitUntilStill(angle)
  timeline.mark('colour-done')

  step('dialog-open')
  await page.getByRole('button', { name: 'Export images' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export images' })
  const estimate = dialog.getByText(/images, about/)
  await estimate.waitFor()
  timeline.mark('dialog-open', { box: await boxOf(estimate) })
  await sleep(900)
  await dialog.getByRole('button', { name: 'Export', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  // Keeps turning the sofa while the server packages: the tray does not block the page.
  await humanDrag(page, at(0.4), at(0.65), 1000)

  step('ready')
  const tray = page.getByRole('region', { name: 'Export progress' })
  const download = tray.getByRole('button', { name: /^Download \(/ })
  await download.waitFor()
  timeline.mark('ready', { box: await boxOf(tray) })

  // Opened before the download so the click is not in the shot that matters.
  await page.getByRole('button', { name: 'Demo controls' }).click()
  const panel = page.getByRole('region', { name: /^Demo controls/ })
  await panel.waitFor()

  step('download-start')
  timeline.mark('download-start', { box: await boxOf(tray) })
  await download.click()

  step('drop')
  const bar = tray.getByRole('progressbar', { name: 'Downloading' })
  await bar.waitFor()
  const dropAt = await pollUntil(() => valueNow(bar), (percent) => percent >= DROP_AT_PERCENT, {
    what: `the download passing ${DROP_AT_PERCENT}%`,
  })
  await panel.getByRole('button', { name: 'Drop network now' }).click()
  timeline.mark('drop', { value: dropAt })

  step('lost')
  const lostText = tray.getByText(/^Connection lost at \d+%/)
  await lostText.waitFor()
  const lostAt = Number(/at (\d+)%/.exec((await lostText.textContent()) ?? '')?.[1])
  if (!Number.isFinite(lostAt)) throw new Error('could not read the percent the tray stopped at')
  timeline.mark('lost', { value: lostAt, box: await boxOf(tray) })
  await sleep(1500)

  step('restore')
  await panel.getByRole('button', { name: 'Restore network' }).click()
  timeline.mark('restore')

  // The lowest percent after the network came back: a download that started over would dip to 0.
  let lowest = lostAt
  const track = async () => {
    const percent = await valueNow(bar)
    if (Number.isFinite(percent)) lowest = Math.min(lowest, percent)
    return percent
  }

  step('resumed')
  await pollUntil(track, (percent) => percent > lostAt, { what: `the download passing ${lostAt}% again` })
  timeline.mark('resumed', { box: await boxOf(tray) })

  step('done')
  const downloaded = tray.getByText(/^Downloaded /)
  await pollUntil(
    async () => (await track(), (await downloaded.count()) > 0),
    (finished) => finished,
    { what: 'the download finishing' },
  )
  timeline.mark('done')

  step('log-shown')
  // The panel itself scrolls on desktop; bring the request log into view the way a person would.
  await panel.evaluate((section) => {
    const scroller = section.firstElementChild
    scroller?.scrollTo({ top: scroller.scrollHeight, behavior: 'smooth' })
  })
  await sleep(700)
  const table = panel.getByRole('table', { name: 'Request log' })
  const rows = await table.locator('tbody tr').filter({ hasText: '/file' }).all()
  if (rows.length < 2) throw new Error(`expected the dropped and the resumed file request in the log, found ${rows.length}`)
  // The log is newest first: the top /file row is the request that finished the download.
  const [, , status, range] = await rows[0].locator('td').allTextContents()
  const problem = resumeProblem({ status: status ?? '', range: range ?? '' }, lowest, lostAt)
  if (problem) throw new Error(`the take does not show a resumed download: ${problem}`)
  // The log scrolls sideways inside the panel: keep only the part of the rows on screen.
  const visible = await boxOf(table.locator('xpath=..'))
  timeline.mark('log-shown', { box: clipBox(unionBox(await Promise.all(rows.map(boxOf))), visible) })

  step('end')
  await sleep(2500)
  timeline.mark('end')
}

async function main(): Promise<void> {
  await mkdir(PUBLIC_DIR, { recursive: true })
  // A timeline left from an earlier take would not match the new video.
  await rm(TIMELINE, { force: true })

  const browser = await chromium.launch()
  const context = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1, colorScheme: 'light' })
  await installCursor(context)
  const page = await context.newPage()
  page.setDefaultTimeout(15_000)
  const viewer = page.getByRole('slider', { name: 'Rotate Wrenmoor Sofa' })

  let current = 'prepare'
  let failed = false
  await page.screencast.start({ path: TAKE, size: SIZE, fps: 25, quality: 90 })
  const timeline = createTimeline(Date.now)
  try {
    await prepare(page, viewer)
    await act(page, viewer, timeline, (name) => (current = name))
  } catch (error) {
    failed = true
    console.error(`Recording failed at "${current}":`, error instanceof Error ? error.message : error)
  } finally {
    await page.screencast.stop()
    await browser.close()
  }

  if (failed) {
    process.exitCode = 1
    return
  }
  await writeFile(TIMELINE, `${JSON.stringify(timeline.toJSON(), null, 2)}\n`)
  console.log(`Wrote ${TAKE} and ${TIMELINE}`)
}

await main()
