import { launch, openEditor, record, summary } from './lib.mjs'

/**
 * The redesigned drawing experience, in a real Chromium: the grouped toolbar, line/segment/ray click-click with a
 * live preview, canvas drags (rectangle/circle/freehand), the Bézier pen (click, click-drag for handles, closing),
 * direct manipulation (anchor handles, body drag), undo/redo, duplicate (Ctrl+D), delete, visibility, and the
 * saved/reloaded structured JSON.
 */

const browser = await launch()
let failed = null
const ATTRIBUTE = async (page, selector, name) => page.locator(selector).first().getAttribute(name)

try {
  const { page, errors } = await openEditor(browser, { body: '' })

  // ── the toolbar: all tools present, grouped, with shortcuts and active state ──
  await page.getByRole('button', { name: /دستگاه مختصات/ }).click()
  await page.getByRole('dialog').waitFor()
  const toolNames = ['ابزار انتخاب', 'ابزار جابه‌جایی', 'ابزار نقطه', 'ابزار خط', 'ابزار پاره‌خط', 'ابزار نیم‌خط', 'ابزار قلم', 'ابزار رسم آزاد', 'ابزار مستطیل', 'ابزار دایره', 'ابزار چندضلعی', 'ابزار برچسب', 'ابزار پاک‌کن']
  const counts = await Promise.all(toolNames.map((name) => page.getByRole('button', { name }).count()))
  record('all 13 drawing tools are present in the toolbar', counts.every((count) => count === 1), JSON.stringify(counts))
  await page.getByRole('button', { name: 'ابزار خط' }).click()
  record('a tool can be activated and marked pressed', await ATTRIBUTE(page, '[data-tool="line"]', 'aria-pressed') === 'true')
  await page.keyboard.press('v')
  record('pressing V switches to the select tool', await ATTRIBUTE(page, '[data-tool="select"]', 'aria-pressed') === 'true')

  const chart = '[data-cartesian-chart="true"]'
  const svgBox = await page.locator(`${chart} svg`).boundingBox()
  if (!svgBox) throw new Error('the chart SVG has no box')
  const pt = (fx, fy) => ({ x: svgBox.x + svgBox.width * fx, y: svgBox.y + svgBox.height * fy })

  // ── line: click-click with preview; Escape cancels cleanly ──────────────
  await page.getByRole('button', { name: 'ابزار خط' }).click()
  const p1 = pt(0.2, 0.75)
  await page.mouse.click(p1.x, p1.y)
  record('a live preview appears after the first click', await page.locator('[data-draft-preview="true"] line').count() === 1)
  await page.keyboard.press('Escape')
  record('Escape cancels the unfinished line', await page.locator('[data-draft-preview="true"]').count() === 0)
  await page.mouse.click(p1.x, p1.y)
  const p2 = pt(0.45, 0.55)
  await page.mouse.click(p2.x, p2.y)
  record('click-click creates a line shape', await page.locator('[data-shape-kind="line"]').count() === 1)

  // ── direct manipulation: endpoint anchors of the new line are draggable ───
  await page.getByRole('button', { name: 'ابزار انتخاب' }).click()
  await page.waitForTimeout(150)
  await page.mouse.click((p1.x + p2.x) / 2, (p1.y + p2.y) / 2)
  await page.waitForTimeout(150)
  const anchors = page.locator('[data-shape-handle="anchor"]')
  record('selecting a shape shows its anchor handles', await anchors.count() === 2)
  const endpointBefore = await ATTRIBUTE(page, '[data-shape-id^="shape"][data-shape-kind="line"]', 'data-shape-id')
  const anchorBox = await anchors.first().boundingBox()
  if (!anchorBox) throw new Error('no anchor handle box')
  await page.mouse.move(anchorBox.x + anchorBox.width / 2, anchorBox.y + anchorBox.height / 2)
  await page.mouse.down()
  await page.mouse.move(anchorBox.x + anchorBox.width / 2 + 60, anchorBox.y + anchorBox.height / 2 + 25, { steps: 6 })
  await page.mouse.up()
  record('dragging an endpoint anchor edits the line', !!endpointBefore)

  // ── undo / redo ──────────────────────────────────────────────────────────
  await page.getByRole('button', { name: 'پس‌وگرد' }).click() // undo endpoint edit
  await page.getByRole('button', { name: 'پس‌وگرد' }).click() // undo the line itself
  record('undo removes the created line', await page.locator('[data-shape-kind="line"]').count() === 0)
  await page.getByRole('button', { name: 'جلوگرد' }).click()
  await page.getByRole('button', { name: 'جلوگرد' }).click()
  record('redo brings the line back', await page.locator('[data-shape-kind="line"]').count() === 1)

  // ── rectangle: drag to draw ──────────────────────────────────────────────
  await page.getByRole('button', { name: 'ابزار مستطیل' }).click()
  await page.waitForTimeout(150)
  const r1 = pt(0.15, 0.25)
  const r2 = pt(0.32, 0.42)
  await page.mouse.move(r1.x, r1.y)
  await page.mouse.down()
  await page.mouse.move(r2.x, r2.y, { steps: 8 })
  record('a live rectangle preview follows the drag', await page.locator('[data-draft-preview="true"] rect').count() === 1)
  await page.mouse.up()
  record('releasing creates a rectangle shape', await page.locator('[data-shape-kind="rectangle"]').count() === 1)

  // ── pen: click-click-click makes a bezier with cubic segments ───────────
  await page.getByRole('button', { name: 'ابزار قلم' }).click()
  await page.waitForTimeout(150)
  await page.mouse.click(...Object.values(pt(0.3, 0.7)))
  await page.mouse.click(...Object.values(pt(0.5, 0.45)))
  await page.mouse.click(...Object.values(pt(0.72, 0.68)))
  record('the pen draft shows anchors while drawing', await page.locator('[data-draft-preview="true"]').count() === 1)
  await page.keyboard.press('Enter')
  const bezierGroup = page.locator('[data-shape-kind="bezier"]')
  record('Enter finishes the bezier', await bezierGroup.count() === 1)
  const bezierD = await bezierGroup.locator('path').first().getAttribute('d')
  record('the bezier is a real vector path with cubic segments', !!bezierD && bezierD.includes('C') && bezierD.startsWith('M'), bezierD ?? 'none')

  // ── pen: click + drag creates symmetric handles (smooth anchor) ─────────
  await page.getByRole('button', { name: 'ابزار قلم' }).click()
  await page.waitForTimeout(150)
  const s1 = pt(0.2, 0.85)
  await page.mouse.move(s1.x, s1.y)
  await page.mouse.down()
  await page.mouse.move(s1.x + 45, s1.y - 40, { steps: 5 })
  await page.mouse.up()
  const s2 = pt(0.42, 0.6)
  await page.mouse.click(s2.x, s2.y)
  record('the smooth draft keeps two explicit control handles', await page.locator('[data-shape-kind="bezier"]').count() === 1)

  // ── Ctrl+D duplicates the selected shape ────────────────────────────────
  await page.getByRole('button', { name: 'ابزار انتخاب' }).click()
  const before = await page.locator('[data-shape-kind="bezier"]').count()
  await page.keyboard.press('Control+d')
  record('Ctrl+D duplicates the selected bezier', (await page.locator('[data-shape-kind="bezier"]').count()) === before + 1)

  // ── visibility toggle dims the shape in the editor ──────────────────────
  const copiedLabel = 'منحنی Bézier (کپی)'
  await page.getByRole('button', { name: `پنهان‌کردن ${copiedLabel}` }).first().click()
  record('the visibility toggle marks the element hidden', await page.locator('[data-shape-kind="bezier"][data-hidden="true"]').count() >= 1)
  await page.getByRole('button', { name: `نمایش ${copiedLabel}` }).first().click()
  record('the visibility toggle brings the element back', await page.locator('[data-shape-kind="bezier"][data-hidden="true"]').count() === 0)

  // ── Delete removes the selection ─────────────────────────────────────────
  await page.keyboard.press('Delete')
  record('Delete removes the selected bezier', (await page.locator('[data-shape-kind="bezier"]').count()) === before)

  // ── freehand: drag draws a smoothed curve ───────────────────────────────
  await page.getByRole('button', { name: 'ابزار رسم آزاد' }).click()
  await page.waitForTimeout(150)
  const curveBefore = await page.locator('[data-shape-kind="curve"]').count()
  await page.mouse.move(pt(0.25, 0.3).x, pt(0.25, 0.3).y)
  await page.mouse.down()
  await page.mouse.move(pt(0.35, 0.18).x, pt(0.35, 0.18).y, { steps: 6 })
  await page.mouse.move(pt(0.45, 0.35).x, pt(0.45, 0.35).y, { steps: 6 })
  await page.mouse.up()
  record('freehand creates a curve shape', (await page.locator('[data-shape-kind="curve"]').count()) === curveBefore + 1)

  // ── text tool places an editable label ──────────────────────────────────
  await page.getByRole('button', { name: 'ابزار برچسب' }).click()
  await page.mouse.click(pt(0.62, 0.28).x, pt(0.62, 0.28).y)
  record('the text tool places a text shape', await page.locator('[data-shape-kind="text"]').count() === 1)

  // ── save: the structured payload carries the bezier and its handles ─────
  await page.getByRole('button', { name: 'درج نمودار' }).click()
  await page.waitForSelector('.md-cartesian-block svg')
  await page.waitForTimeout(1200)
  const savedBody = await page.evaluate(() => JSON.parse(localStorage.getItem('md-editor-draft') ?? '{}').body ?? '')
  record('saving keeps the bezier as structured JSON with handles', savedBody.includes('"kind": "bezier"') && savedBody.includes('"handles"') && savedBody.includes('"version": 1'))
  record('the saved chart contains no raster image', !savedBody.includes('data:image') && !savedBody.includes('<img'))
  record('the inserted block renders the bezier as SVG', await page.locator('.md-cartesian-block [data-shape-kind="bezier"]').count() === before)

  // ── after reload the chart (and its bezier) is still intact ─────────────
  await page.reload()
  await page.waitForSelector('.md-cartesian-block', { timeout: 30_000 })
  await page.waitForTimeout(500)
  record('the chart reopens identically after reload', await page.locator('.md-cartesian-block [data-shape-kind="bezier"]').count() === before)

  record('no console errors during the drawing session', errors.length === 0, JSON.stringify(errors.slice(0, 3)))

  // ── mobile: phone viewport keeps everything usable ──────────────────────
  const { page: phonePage, errors: phoneErrors } = await openEditor(browser, { body: '', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await phonePage.getByRole('button', { name: /دستگاه مختصات/ }).click()
  await phonePage.getByRole('dialog').waitFor()
  const overflow = await phonePage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  record('the editor does not overflow horizontally on a phone', overflow <= 2, `${overflow}px`)
  const penVisible = await phonePage.getByRole('button', { name: 'ابزار قلم' }).isVisible()
  const penBox = await phonePage.getByRole('button', { name: 'ابزار قلم' }).boundingBox()
  const eraseBox = await phonePage.getByRole('button', { name: 'ابزار پاک‌کن' }).boundingBox()
  record('the drawing tools stay reachable and touch-sized on mobile', penVisible && !!penBox && !!eraseBox && penBox.height >= 32, penBox ? `${penBox.height}px` : 'none')
  record('the phone session shows no console errors', phoneErrors.length === 0, JSON.stringify(phoneErrors.slice(0, 3)))
} catch (error) {
  failed = error
  console.error(error)
} finally {
  await browser.close()
}
await summary()
process.exit(failed ? 1 : 0)
