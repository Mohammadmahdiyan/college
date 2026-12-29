import { execSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { launch, openEditor, record, summary, BASE, shot } from './lib.mjs'

/**
 * Round-4 upgrade of the Cartesian tool, in a real Chromium: dark/light theme of the shared SVG (no reload),
 * deleting every kind of element (Delete/Backspace/panel/right-click/clear-all with confirmation), the typed
 * quick-add box (points, vertical/horizontal lines, functions, safe errors), Photoshop-style snap to grid with a
 * pixel-based radius, save/reload and the public page in both themes, and the mobile width.
 */

const ROOT = process.env.REPO_ROOT ?? process.cwd()
const ARTICLE = path.join(ROOT, 'content/sem1/cartesian-upgrade-test')
const browser = await launch()
let failed = null

const ATTRIBUTE = async (page, selector, name) => page.locator(selector).first().getAttribute(name)
const DIALOG = '[role="dialog"]'
const CHART = `${DIALOG} [data-cartesian-chart="true"]`

/** Screenshots are artefacts, not assertions: a headless font/CSS stall must not hide the test result. */
async function safeShot(page, target, options = {}) {
  try {
    await page.screenshot({ path: target, timeout: 10_000, ...options })
  } catch (error) {
    console.log(`screenshot skipped (${target}): ${error.message.split('\n')[0]}`)
  }
}

const gridX = (page, value) =>
  page.locator(`${CHART} [data-grid-x="${value}"]`).first().evaluate((el) => el.getBoundingClientRect().left)
const gridY = (page, value) =>
  page.locator(`${CHART} [data-grid-y="${value}"]`).first().evaluate((el) => el.getBoundingClientRect().top)

try {
  const { page, errors } = await openEditor(browser, { body: '' })

  await page.getByRole('button', { name: /دستگاه مختصات/ }).click()
  await page.getByRole('dialog').waitFor()

  // ── 1+2 ── the chart follows the theme live (a MutationObserver watches <html class>), no reload ──
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await page.waitForFunction(() => document.querySelector('[role="dialog"] [data-cartesian-chart]')?.getAttribute('data-chart-theme') === 'dark', null, { timeout: 5_000 })
  record('dark mode: the chart reports itself as dark', (await ATTRIBUTE(page, CHART, 'data-chart-theme')) === 'dark')
  const darkRect = await page.locator(`${CHART} svg > rect`).first().getAttribute('fill')
  const darkGrid = await page.locator(`${CHART} [data-grid="true"]`).getAttribute('stroke')
  const darkTicks = await page.locator(`${CHART} [data-ticks="x"]`).getAttribute('fill')
  record('dark mode: background, grid and tick numbers are theme-resolved (no white chrome)', darkRect === '#1c1c1c' && darkGrid === '#4b5563' && darkTicks === '#c4c4c4', JSON.stringify({ darkRect, darkGrid, darkTicks }))
  record('dark mode: the dialog surface follows the theme', await page.locator(`${DIALOG}`).evaluate((el) => getComputedStyle(el).backgroundColor) !== 'rgb(255, 255, 255)')
  await safeShot(page, shot('cartesian-upgrade-dark.png'))

  await page.evaluate(() => document.documentElement.classList.remove('dark'))
  await page.waitForFunction(() => document.querySelector('[role="dialog"] [data-cartesian-chart]')?.getAttribute('data-chart-theme') === 'light', null, { timeout: 5_000 })
  const lightRect = await page.locator(`${CHART} svg > rect`).first().getAttribute('fill')
  const lightGrid = await page.locator(`${CHART} [data-grid="true"]`).getAttribute('stroke')
  record('light mode: background and grid are theme-resolved again, without a reload', lightRect === '#ffffff' && lightGrid === '#94a3b8', JSON.stringify({ lightRect, lightGrid }))
  await safeShot(page, shot('cartesian-upgrade-light.png'))

  // ── 1+2 ── the real theme toggle (SiteShell «تیره»/«روشن») is honoured when the chart is (re)opened ──
  await page.getByRole('button', { name: 'انصراف' }).click()
  await page.getByRole('button', { name: 'تیره' }).first().click()
  await page.getByRole('button', { name: /دستگاه مختصات/ }).click()
  await page.getByRole('dialog').waitFor()
  record('dark mode: the site theme toggle is applied by the shared renderer', (await ATTRIBUTE(page, CHART, 'data-chart-theme')) === 'dark')
  await page.getByRole('button', { name: 'انصراف' }).click()
  await page.getByRole('button', { name: 'روشن' }).first().click()
  await page.getByRole('button', { name: /دستگاه مختصات/ }).click()
  await page.getByRole('dialog').waitFor()
  record('light mode: the site theme toggle switches the chart back', (await ATTRIBUTE(page, CHART, 'data-chart-theme')) === 'light')

  // ── 1 ── a user-chosen custom colour is never rewritten by a theme switch ──
  await page.getByRole('tab', { name: /شبکه و محور/ }).click()
  await page.getByRole('checkbox', { name: 'رنگ شبکه — پیروی از تم' }).uncheck()
  await page.getByLabel('رنگ شبکه (کد رنگ)').fill('#ff0000')
  const customLight = await page.locator(`${CHART} [data-grid="true"]`).getAttribute('stroke')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await page.waitForFunction(() => document.querySelector('[role="dialog"] [data-cartesian-chart]')?.getAttribute('data-chart-theme') === 'dark', null, { timeout: 5_000 })
  const customDark = await page.locator(`${CHART} [data-grid="true"]`).getAttribute('stroke')
  record('a custom grid colour survives the switch to dark mode, untouched', customLight === '#ff0000' && customDark === '#ff0000', JSON.stringify({ customLight, customDark }))
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
  await page.getByRole('checkbox', { name: 'رنگ شبکه — پیروی از تم' }).check()
  await page.waitForFunction(() => document.querySelector('[role="dialog"] [data-cartesian-chart]')?.getAttribute('data-chart-theme') === 'light', null, { timeout: 5_000 })
  const restored = await page.locator(`${CHART} [data-grid="true"]`).getAttribute('stroke')
  record('the «پیروی از تم» opt-in restores theme-following after a custom colour', restored === '#94a3b8', String(restored))

  // ── 10+11+12 ── Snap: 0.95 → 1 at the default zoom and after zooming; free movement with it off ──
  // (Each placement uses a different grid-y row so the clicks never land on an existing point's hit circle.)
  await page.getByRole('button', { name: 'ابزار نقطه' }).click()
  const svgBox = await page.locator(`${CHART} svg`).boundingBox()
  if (!svgBox) throw new Error('the chart has no SVG box')
  const x1 = await gridX(page, '1')
  const x2 = await gridX(page, '2')
  const unit = x2 - x1
  const row1 = await gridY(page, '1')
  const pointsBefore = await page.locator('[data-point-id]').count()
  await page.mouse.click(x1 - 0.05 * unit, row1) // data coordinate ≈ (0.95, 1)
  record('snap: a point is added at the clicked spot', await page.locator('[data-point-id]').count() === pointsBefore + 1)
  const snappedPoint = page.locator('[data-point-id]').last()
  record('snap: 0.95 is pulled to 1', (await snappedPoint.getAttribute('data-point-x')) === '1', String(await snappedPoint.getAttribute('data-point-x')))

  await page.mouse.move(x1 - 0.05 * unit, row1)
  record('snap: the indicator and the readout show the snapped position', await page.locator(`${CHART} [data-snap-indicator="true"]`).count() === 1
    && (await ATTRIBUTE(page, `${CHART} [data-cursor-readout="true"]`, 'data-snapped')) === 'true')

  // The snap radius is measured in pixels, so zooming must keep working.
  await page.getByRole('button', { name: 'بزرگ‌نمایی' }).click()
  await page.waitForTimeout(150)
  await page.getByRole('button', { name: 'بزرگ‌نمایی' }).click()
  await page.waitForTimeout(150)
  const zx1 = await gridX(page, '1')
  const zx2 = await gridX(page, '2')
  const zunit = zx2 - zx1
  const zrow2 = await gridY(page, '2')
  await page.mouse.click(zx1 - 0.05 * zunit, zrow2) // data ≈ (0.95, 2) on the zoomed view
  const zoomedPointId = `point-${pointsBefore + 2}`
  record('snap: still pulls 0.95 → 1 after zooming in', (await ATTRIBUTE(page, `[data-point-id="${zoomedPointId}"]`, 'data-point-x')) === '1', `id ${zoomedPointId}`)
  await page.getByRole('button', { name: 'بازنشانی نما' }).first().click()
  await page.waitForTimeout(150)
  const x1r = await gridX(page, '1')
  const x2r = await gridX(page, '2')
  const runit = x2r - x1r
  const rowNeg1 = await gridY(page, '-1')
  await page.mouse.click(x1r + 0.5 * runit, rowNeg1) // exactly between 1 and 2: far outside the radius
  record('snap: the pointer is not trapped — 1.5 stays 1.5', (await page.locator('[data-point-id]').last().getAttribute('data-point-x')) === '1.5')

  const row3 = await gridY(page, '3')
  const beforeFreeClick = await page.locator('[data-point-id]').count()
  await page.getByRole('button', { name: 'گیرش شبکه (Snap)' }).click()
  record('snap: the toolbar toggle turns it off', (await ATTRIBUTE(page, '[data-snap-toggle="true"]', 'aria-pressed')) === 'false')
  await page.mouse.click(x1r - 0.07 * runit, row3) // data ≈ (0.93, 3)
  const afterFreeClick = await page.locator('[data-point-id]').count()
  const freePoint = Number(await page.locator('[data-point-id]').last().getAttribute('data-point-x'))
  record('snap: with snap off the pointer moves freely (a new point near 0.93, not 1)', afterFreeClick === beforeFreeClick + 1 && Math.abs(freePoint - 0.93) < 0.05, String(freePoint))
  await page.mouse.move(x1r - 0.07 * runit, row3)
  record('snap: the readout is free when disabled', (await ATTRIBUTE(page, `${CHART} [data-cursor-readout="true"]`, 'data-snapped')) === 'false')
  await page.getByRole('button', { name: 'گیرش شبکه (Snap)' }).click()
  record('snap: it turns back on', (await ATTRIBUTE(page, '[data-snap-toggle="true"]', 'aria-pressed')) === 'true')
  await page.getByRole('button', { name: 'ابزار انتخاب' }).click()

  const FGX = `${CHART} [data-functions="true"] [data-function-id]`
  // ── 3+6+7+8+9 ── Typed quick-add: lines, points, functions, safe errors ──
  const quick = page.locator('#cartesian-quick-add')
  await quick.fill('x = 1')
  await quick.press('Enter')
  record('quick-add: x = 1 draws a vertical line (a real element, not text)', await page.locator('[data-shape-kind="line"]').count() === 1, String(await page.locator('[data-shape-kind="line"]').count()))
  record('quick-add: the vertical line is listed as «x = 1» and can be deleted from its panel', await page.getByRole('button', { name: 'حذف x = 1' }).count() >= 1)

  await quick.fill('y = 2')
  await quick.press('Enter')
  record('quick-add: y = 2 draws a horizontal line', await page.locator('[data-shape-kind="line"]').count() === 2, String(await page.locator('[data-shape-kind="line"]').count()))

  const pointsBeforeQuickAdd = await page.locator('[data-point-id]').count()
  await quick.fill('(1, -1)')
  await quick.press('Enter')
  record('quick-add: (1, -1) adds a point at exactly (1, -1)', await page.locator('[data-point-id]').count() === pointsBeforeQuickAdd + 1
    && (await page.locator('[data-point-id]').last().getAttribute('data-point-x')) === '1'
    && (await page.locator('[data-point-id]').last().getAttribute('data-point-y')) === '-1')

  const FG = FGX
  const functionsBefore = await page.locator(FG).count()
  await quick.fill('y = x^2')
  await quick.press('Enter')
  record('quick-add: y = x^2 plots a parabola', await page.locator(FG).count() === functionsBefore + 1
    && await page.locator(`${CHART} [data-functions="true"] path`).count() >= 1)

  await quick.fill('y = x +')
  await quick.press('Enter')
  record('quick-add: a syntax error shows a readable message and adds nothing', await page.locator('[data-quick-add-form] [role="alert"]').count() === 1
    && await page.locator(FG).count() === functionsBefore + 1)
  await quick.fill('alert(1)')
  await quick.press('Enter')
  record('quick-add: hostile input is rejected, never executed', await page.locator('[data-quick-add-form] [role="alert"]').count() === 1
    && await page.locator(FG).count() === functionsBefore + 1)
  await quick.fill('y = 2x') // valid input: the error message clears as the user edits
  record('quick-add: the error clears as the user fixes the input', await page.locator('[data-quick-add-form] [role="alert"]').count() === 0)
  await quick.fill('')

  // ── 2+4 ── Delete with the keyboard: Delete, Backspace, and Undo/Redo of a deletion ──
  await page.locator('[data-point-id="point-1"] [role="button"]').click()
  await page.keyboard.press('Delete')
  record('Delete removes the selected point A', await page.locator('[data-point-id="point-1"]').count() === 0)
  record('the selection is cleared after a delete', await page.getByRole('button', { name: 'حذف انتخاب‌شده' }).isDisabled())
  await page.getByRole('button', { name: 'پس‌وگرد' }).click()
  record('undo brings point A back', await page.locator('[data-point-id="point-1"]').count() === 1)
  await page.getByRole('button', { name: 'جلوگرد' }).click()
  record('redo deletes point A again', await page.locator('[data-point-id="point-1"]').count() === 0)
  await page.keyboard.press('Control+z')
  record('Ctrl+Z also undoes the deletion', await page.locator('[data-point-id="point-1"]').count() === 1)

  await page.locator('[data-point-id="point-2"] [role="button"]').click()
  await page.keyboard.press('Backspace')
  record('Backspace removes the selected point B', await page.locator('[data-point-id="point-2"]').count() === 0)
  await page.keyboard.press('Control+z')
  record('undo restores point B', await page.locator('[data-point-id="point-2"]').count() === 1)

  // ── 5+6+7 ── Delete with the right-click menu and from the settings panel ──
  const hitC = page.locator('[data-point-id="point-3"] [role="button"]')
  await hitC.scrollIntoViewIfNeeded()
  await hitC.click({ button: 'right' })
  await page.waitForTimeout(250)
  record('right-click opens the element context menu', await page.locator('[data-cartesian-context-menu="true"]').count() === 1)
  await page.locator('[data-context-delete="true"]').click()
  record('the context menu deletes the element and closes', await page.locator('[data-point-id="point-3"]').count() === 0
    && await page.locator('[data-cartesian-context-menu="true"]').count() === 0)
  await page.keyboard.press('Control+z')
  record('undo restores the element deleted from the menu', await page.locator('[data-point-id="point-3"]').count() === 1)

  await page.getByRole('tab', { name: /شکل‌ها/ }).click()
  await page.getByRole('button', { name: 'حذف y = 2' }).click()
  record('a line can be deleted from the shapes panel', await page.getByRole('button', { name: 'حذف y = 2' }).count() === 0)
  await page.keyboard.press('Control+z')
  record('undo restores the panel-deleted line', await page.getByRole('button', { name: 'حذف y = 2' }).count() === 1)

  await page.getByRole('tab', { name: /توابع/ }).click()
  // y = x^2 at x = 0.6 → y = 0.36. Away from the axis lines (they render above the curve) and off the bbox centre.
  const funcX1 = await gridX(page, '1')
  const funcX2 = await gridX(page, '2')
  const funcUnit = funcX2 - funcX1
  const funcOriginX = await gridX(page, '0')
  const funcOriginY = await gridY(page, '0')
  await page.mouse.click(funcOriginX + 0.6 * funcUnit, funcOriginY - 0.36 * funcUnit, { button: 'right' })
  await page.waitForTimeout(250)
  record('right-click selects a plotted function and opens the menu', await page.locator('[data-cartesian-context-menu="true"]').count() === 1)
  await page.locator('[data-context-delete="true"]').click()
  record('the function is deleted from its context menu', await page.locator(`${FGX}[data-function-id="function-1"]`).count() === 0)
  await page.keyboard.press('Control+z')
  record('undo restores the deleted function', await page.locator(`${FGX}[data-function-id="function-1"]`).count() === 1)

  // ── right-click deletes a shape (the sample segment AB) and is undoable ──
  const segUnit = (await gridX(page, '1')) - (await gridX(page, '0'))
  const segX = (await gridX(page, '0')) - 0.5 * segUnit
  const segY = ((await gridY(page, '2')) + (await gridY(page, '3'))) / 2
  const shapesBefore = await page.locator(`${CHART} [data-shape-id]`).count()
  await page.mouse.click(segX, segY, { button: 'right' })
  await page.waitForTimeout(250)
  record('right-click on a segment selects it and opens the menu', await page.locator('[data-cartesian-context-menu="true"]').count() === 1)
  await page.locator('[data-context-delete="true"]').click()
  record('the segment is gone after the menu delete', await page.locator(`${CHART} [data-shape-id]`).count() === shapesBefore - 1)
  await page.keyboard.press('Control+z')
  record('undo restores the segment deleted from the menu', await page.locator(`${CHART} [data-shape-id]`).count() === shapesBefore)

  // ── clear-all with confirmation ──
  await page.getByRole('tab', { name: /شبکه و محور/ }).click()
  await page.getByRole('button', { name: 'پاک‌کردن همهٔ عناصر…' }).scrollIntoViewIfNeeded()
  await page.getByRole('button', { name: 'پاک‌کردن همهٔ عناصر…' }).click()
  const confirm = page.locator('[role="alertdialog"]', { hasText: 'همهٔ نقطه‌ها' })
  record('clear-all asks for confirmation first', await confirm.count() === 1)
  await confirm.getByRole('button', { name: 'انصراف' }).click()
  record('cancelling keeps every element', await page.locator('[data-point-id]').count() > 0)
  await page.getByRole('button', { name: 'پاک‌کردن همهٔ عناصر…' }).click()
  await page.locator('[role="alertdialog"]', { hasText: 'همهٔ نقطه‌ها' }).getByRole('button', { name: 'حذف همهٔ عناصر' }).click()
  record('confirming clears every drawn element', await page.locator('[data-point-id]').count() === 0
    && await page.locator('[data-shape-kind]').count() === 0
    && await page.locator('[data-function-id]').count() === 0)
  record('the axes and grid survive clear-all', await page.locator(`${CHART} [data-axis="x"]`).count() === 1 && await page.locator(`${CHART} [data-axis="y"]`).count() === 1)
  await page.getByRole('button', { name: 'پس‌وگرد' }).click()
  record('undo restores everything after clear-all', await page.locator('[data-point-id]').count() > 0)

  // ── 13 ── save, reload and be sure nothing is lost ──
  const beforeReload = {
    points: await page.locator('[data-point-id]').count(),
    shapes: await page.locator('[data-shape-kind]').count(),
    functions: await page.locator(FGX).count(),
  }
  await page.getByRole('button', { name: 'درج نمودار' }).click()
  await page.waitForSelector('.md-cartesian-block svg')
  await page.waitForTimeout(800)
  const savedBody = await page.evaluate(() => JSON.parse(localStorage.getItem('md-editor-draft') ?? '{}').body ?? '')
  record('the saved Markdown carries the typed lines as structured JSON', typeof savedBody === 'string' && savedBody.includes('"x = 1"') && savedBody.includes('"label": "A"'))
  await page.reload()
  await page.waitForSelector('.md-cartesian-block', { timeout: 30_000 })
  await page.waitForTimeout(600)
  const afterReload = {
    points: await page.locator('.md-cartesian-block [data-point-id]').count(),
    shapes: await page.locator('.md-cartesian-block [data-shape-kind]').count(),
    functions: await page.locator('.md-cartesian-block [data-functions="true"] [data-function-id]').count(),
  }
  record('after a reload everything is still there', JSON.stringify(beforeReload) === JSON.stringify(afterReload), `${JSON.stringify(beforeReload)} → ${JSON.stringify(afterReload)}`)

  // ── 14 ── the public page: same renderer, theme switch without reload and no editor UI ──
  await mkdir(ARTICLE, { recursive: true })
  await writeFile(path.join(ARTICLE, 'index.md'), `---\ntags: [آزمون, نمودار]\n---\n\n# دستگاه مختصات ارتقایافته\n\n${savedBody}\n`, 'utf8')
  execSync('npm run content', { cwd: ROOT, stdio: 'pipe' })

  const publicPage = await page.context().newPage()
  const publicRequests = []
  publicPage.on('request', (request) => {
    const url = request.url()
    if (!url.startsWith(BASE) && !url.startsWith('data:') && !url.startsWith('blob:')) publicRequests.push(url)
  })
  await publicPage.goto(`${BASE}/media/sem1/cartesian-upgrade-test`, { waitUntil: 'domcontentloaded' })
  await publicPage.waitForSelector('[data-cartesian-public]', { timeout: 60_000 })
  await publicPage.waitForTimeout(500)
  record('the public page renders the saved chart', await publicPage.locator('[data-cartesian-public] [data-cartesian-chart]').count() === 1)
  const publicTheme = await ATTRIBUTE(publicPage, '[data-cartesian-public] [data-cartesian-chart]', 'data-chart-theme')
  record('the public chart starts in light mode', publicTheme === 'light', String(publicTheme))
  await publicPage.getByRole('button', { name: 'تیره' }).first().click()
  await publicPage.waitForFunction(() => document.querySelector('[data-cartesian-public] [data-cartesian-chart]')?.getAttribute('data-chart-theme') === 'dark', null, { timeout: 5_000 })
  const publicDarkRect = await publicPage.locator('[data-cartesian-public] svg > rect').first().getAttribute('fill')
  record('the public chart flips to dark without a reload', publicDarkRect === '#1c1c1c', String(publicDarkRect))
  record('the public chart has no editing UI', await publicPage.locator('[data-cartesian-public] [data-tool]').count() === 0
    && await publicPage.locator('[data-cartesian-public] [data-cursor-readout]').count() === 0)
  record('the public page loads nothing from a CDN', publicRequests.length === 0, JSON.stringify(publicRequests.slice(0, 4)))
  await safeShot(publicPage, shot('cartesian-upgrade-public-dark.png'))
  await publicPage.getByRole('button', { name: 'روشن' }).first().click()
  await publicPage.waitForFunction(() => document.querySelector('[data-cartesian-public] [data-cartesian-chart]')?.getAttribute('data-chart-theme') === 'light', null, { timeout: 5_000 })
  await publicPage.close()

  // ── 15 ── the same on a phone-width page ──
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fa-IR', isMobile: true, hasTouch: true, deviceScaleFactor: 3 })
  const phonePage = await phone.newPage()
  await phonePage.goto(`${BASE}/media/sem1/cartesian-upgrade-test`, { waitUntil: 'domcontentloaded' })
  await phonePage.waitForSelector('[data-cartesian-public]', { timeout: 60_000 })
  const metrics = await phonePage.evaluate(() => {
    const chart = document.querySelector('[data-cartesian-public] svg')
    return { scroll: document.documentElement.scrollWidth, inner: window.innerWidth, chartWidth: chart?.getBoundingClientRect().width ?? 0 }
  })
  record('the public chart fits a 390 px phone with no sideways scroll', metrics.scroll <= metrics.inner + 1 && metrics.chartWidth <= metrics.inner && metrics.chartWidth > 250, JSON.stringify(metrics))
  await safeShot(phonePage, shot('cartesian-upgrade-mobile-public.png'))
  await phone.close()

  console.log('editor errors:', errors.filter((line) => !line.includes("hasn't mounted")).slice(0, 5))
} catch (error) {
  failed = error
} finally {
  await rm(ARTICLE, { recursive: true, force: true })
  try {
    execSync('npm run content', { cwd: ROOT, stdio: 'pipe' })
    execSync('git checkout -- content/media.json', { cwd: ROOT, stdio: 'pipe' })
  } catch {
    // Cleanup best effort; the test result above is already recorded.
  }
  await browser.close()
}
if (failed) throw failed
const ok = await summary()
process.exit(ok ? 0 : 1)
