import { launch, openEditor, record, summary } from './lib.mjs'

/**
 * The «شکل هندسی» library and editor, in a real Chromium: the picker opens from the article toolbar, the figure
 * editor draws an altitude on a right triangle (dashed line + h), x/y labels, a right-angle mark, a measurement,
 * undo/redo, then the figure is inserted into the article as structured JSON (a versioned `geometry` fence),
 * survives a reload, and reopens in the editor with every part intact.
 *
 * The dialog re-centers as the sidebar grows, so the canvas box is re-measured before every interaction.
 */

const browser = await launch()
let failed = null

try {
  const { page, errors } = await openEditor(browser, { body: '' })

  // ── the toolbar button and the picker with its categories ───────────────
  await page.getByRole('button', { name: 'شکل هندسی' }).click()
  await page.getByRole('dialog').waitFor()
  record('the picker opens with the three categories', await page.getByRole('tab', { name: 'دوبعدی' }).count() === 1
    && await page.getByRole('tab', { name: 'سه‌بعدی' }).count() === 1
    && await page.getByRole('tab', { name: 'خطوط و اجزای هندسی' }).count() === 1)
  const twoDCount = await page.locator('div[role="dialog"] button').filter({ hasText: /مثلث|مربع|مستطیل|دایره/ }).count()
  record('the 2D tab shows the basic shapes', twoDCount >= 8, `${twoDCount}`)
  await page.getByRole('tab', { name: 'سه‌بعدی' }).click()
  record('the 3D tab shows مکعب / کره / استوانه', await page.getByRole('button', { name: 'مکعب', exact: true }).count() === 1
    && await page.getByRole('button', { name: 'مکعب‌مستطیل', exact: true }).count() === 1
    && await page.getByRole('button', { name: 'کره', exact: true }).count() === 1
    && await page.getByRole('button', { name: 'استوانه', exact: true }).count() === 1
    && await page.getByRole('button', { name: 'مخروط', exact: true }).count() === 1)
  await page.getByRole('tab', { name: 'خطوط و اجزای هندسی' }).click()
  record('the lines tab shows ارتفاع / عمودمنصف / نیمساز', await page.getByRole('button', { name: 'ارتفاع', exact: true }).count() === 1
    && await page.getByRole('button', { name: 'عمودمنصف', exact: true }).count() === 1
    && await page.getByRole('button', { name: 'نیمساز زاویه', exact: true }).count() === 1)
  await page.getByRole('tab', { name: 'دوبعدی' }).click()
  await page.getByRole('button', { name: 'مثلث قائم‌الزاویه', exact: true }).click()
  await page.waitForSelector('svg[aria-label="بوم ویرایش شکل"]')
  record('picking a shape opens the figure editor', (await page.getByRole('dialog').innerText()).includes('مثلث قائم‌الزاویه'))

  const freshPt = async (vx, vy) => {
    const box = await page.locator('svg[aria-label="بوم ویرایش شکل"]').boundingBox()
    if (!box) throw new Error('the figure canvas has no box')
    return { x: box.x + (box.width * vx) / 240, y: box.y + (box.height * vy) / 170 }
  }
  const canvasTexts = () => page.locator('svg[aria-label="بوم ویرایش شکل"] text').allTextContents()

  // ── acceptance: altitude (dashed line from apex to base) ────────────────
  await page.getByRole('button', { name: /خط — ساده/ }).click()
  const apex = await freshPt(92, 18)
  const foot = await freshPt(92, 150)
  await page.mouse.move(apex.x, apex.y)
  await page.mouse.down()
  await page.mouse.move(foot.x, foot.y, { steps: 10 })
  await page.mouse.up()
  record('dragging with the line tool creates the altitude', (await page.locator('[role="dialog"] aside').innerText()).includes('خط انتخاب‌شده'))
  await page.locator('#geometry-line-dash').selectOption('dashed')
  record('the altitude line becomes dashed', await page.locator('#geometry-line-dash').inputValue() === 'dashed')

  // ── acceptance: h next to the altitude ──────────────────────────────────
  await page.getByRole('button', { name: /^متن/ }).click()
  const hPoint = await freshPt(104, 84)
  await page.mouse.click(hPoint.x, hPoint.y)
  await page.locator('#geometry-text').fill('h')
  await page.locator('#geometry-text').blur()

  // ── acceptance: x and y on the two legs ─────────────────────────────────
  await page.getByRole('button', { name: /^متن/ }).click()
  const xPoint = await freshPt(66, 84)
  await page.mouse.click(xPoint.x, xPoint.y)
  await page.locator('#geometry-text').fill('x')
  await page.locator('#geometry-text').blur()
  await page.getByRole('button', { name: /^متن/ }).click()
  const yPoint = await freshPt(126, 158)
  await page.mouse.click(yPoint.x, yPoint.y)
  await page.locator('#geometry-text').fill('y')
  await page.locator('#geometry-text').blur()
  const texts = await canvasTexts()
  record('the two legs carry x and y (and h stays)', ['h', 'x', 'y'].every((label) => texts.includes(label)), JSON.stringify(texts))

  // ── acceptance: the right-angle mark ─────────────────────────────────────
  await page.getByRole('button', { name: /زاویهٔ قائمه/ }).click()
  const markPoint = await freshPt(58, 152)
  await page.mouse.click(markPoint.x, markPoint.y)
  record('the right-angle mark is placed at the vertex', (await page.locator('[role="dialog"] aside').innerText()).includes('نشانه انتخاب‌شده'))

  // ── undo/redo of the last placed mark ────────────────────────────────────
  await page.keyboard.press('Control+z')
  const afterUndo = await canvasTexts()
  record('undo removes the right-angle mark (texts intact)', afterUndo.includes('h') && (await page.locator('[role="dialog"] aside').innerText()).includes('چیزی انتخاب نشده'))
  await page.keyboard.press('Control+y')
  const redoDisabled = await page.getByRole('button', { name: 'ازنو (Ctrl+Y)' }).isDisabled()
  record('redo brings the right-angle mark back (redo queue drained)', redoDisabled)

  // ── measurement on the base with a numeric label ─────────────────────────
  await page.getByRole('button', { name: /اندازه — ضلع/ }).click()
  const m1 = await freshPt(70, 163)
  const m2 = await freshPt(188, 163)
  await page.mouse.move(m1.x, m1.y)
  await page.mouse.down()
  await page.mouse.move(m2.x, m2.y, { steps: 8 })
  await page.mouse.up()
  await page.locator('#geometry-measure-label').fill('5')
  await page.locator('#geometry-measure-label').blur()
  record('the base carries a measurement with a variable label', await page.locator('#geometry-measure-label').inputValue() === '5')

  // ── insert into the article as structured JSON ───────────────────────────
  await page.getByRole('button', { name: 'افزودن به مقاله' }).click()
  await page.waitForSelector('.md-geometry-block svg', { timeout: 30_000 })
  await page.waitForTimeout(1200)
  const savedBody = await page.evaluate(() => JSON.parse(localStorage.getItem('md-editor-draft') ?? '{}').body ?? '')
  record('the article keeps the figure as structured JSON',
    savedBody.includes('```geometry') && savedBody.includes('"kind": "triangle-right"') && savedBody.includes('"dash": "dashed"')
    && savedBody.includes('"text": "h"') && savedBody.includes('"mark": "rightAngle"'),
    savedBody.match(/```geometry/) ? 'fence ok' : 'fence missing')
  record('the figure is not stored as a raster image', !savedBody.includes('data:image') && !savedBody.includes('<img'))

  // ── after reload everything is intact and re-editable ────────────────────
  await page.reload()
  await page.waitForSelector('.md-geometry-block', { timeout: 30_000 })
  await page.waitForTimeout(600)
  record('the figure reopens after reload', await page.locator('.md-geometry-preview svg').count() === 1)
  await page.getByRole('button', { name: 'ویرایش شکل' }).click()
  await page.getByRole('dialog').waitFor()
  record('the figure reopens in the editor with its base kind', (await page.getByRole('dialog').innerText()).includes('مثلث قائم‌الزاویه'))
  const dashedStrokes = await page.locator('svg[aria-label="بوم ویرایش شکل"] line[stroke-dasharray="8 6"], svg[aria-label="بوم ویرایش شکل"] line[stroke-dasharray="5 4"]').count()
  const reopenedTexts = await canvasTexts()
  record('the parts survived the round trip (dashed altitude + h, x, y)',
    dashedStrokes >= 1 && reopenedTexts.includes('h') && reopenedTexts.includes('x') && reopenedTexts.includes('y'),
    JSON.stringify({ dashedStrokes, reopenedTexts }))
  await page.getByRole('button', { name: 'ذخیرهٔ تغییرات' }).click()
  await page.waitForTimeout(400)
  record('saving again after reopening works', await page.getByRole('dialog').count() === 0)

  // ── dark theme: the inserted figure follows the site theme live (no reload) ─
  const lightStroke = await page.locator('.md-geometry-preview svg polygon').first().getAttribute('stroke')
  await page.evaluate(() => document.documentElement.classList.add('dark'))
  await page.waitForFunction(
    () => document.querySelector('.md-geometry-preview svg polygon')?.getAttribute('stroke') === '#e8eaed',
    null,
    { timeout: 5_000 },
  )
  const darkStroke = await page.locator('.md-geometry-preview svg polygon').first().getAttribute('stroke')
  await page.evaluate(() => document.documentElement.classList.remove('dark'))
  record('dark mode: the figure re-resolves its auto ink live', lightStroke === '#111827' && darkStroke === '#e8eaed', JSON.stringify({ lightStroke, darkStroke }))

  record('no console errors during the session', errors.length === 0, JSON.stringify(errors.slice(0, 3)))

  // ── mobile: the picker and editor stay usable at 390 px ──────────────────
  const { page: phonePage, errors: phoneErrors } = await openEditor(browser, { body: '', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await phonePage.getByRole('button', { name: 'شکل هندسی' }).click()
  await phonePage.getByRole('dialog').waitFor()
  const overflow = await phonePage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  record('the picker does not overflow horizontally on a phone', overflow <= 2, `${overflow}px`)
  await phonePage.getByRole('tab', { name: 'سه‌بعدی' }).click()
  await phonePage.getByRole('button', { name: 'مکعب', exact: true }).click()
  await phonePage.waitForSelector('svg[aria-label="بوم ویرایش شکل"]')
  const phoneOverflow = await phonePage.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  record('the figure editor does not overflow horizontally on a phone', phoneOverflow <= 2, `${phoneOverflow}px`)
  record('the insert button stays reachable on mobile', await phonePage.getByRole('button', { name: 'افزودن به مقاله' }).isVisible())
  record('the phone session shows no console errors', phoneErrors.length === 0, JSON.stringify(phoneErrors.slice(0, 3)))
} catch (error) {
  failed = error
  console.error(error)
} finally {
  await browser.close()
}
await summary()
process.exit(failed ? 1 : 0)
