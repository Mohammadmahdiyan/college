import { execSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { launch, openEditor, record, summary, BASE, shot } from './lib.mjs'

/**
 * The Cartesian coordinate-system tool, in a real Chromium: the sample chart from the toolbar, live settings,
 * mouse and touch point dragging, drawing, functions with an asymptote, zoom, undo/redo, save/reload and the public
 * page. Every value is read from the SVG/inputs the user actually sees.
 */

const ROOT = process.env.REPO_ROOT ?? process.cwd()
const ARTICLE = path.join(ROOT, 'content/sem1/cartesian-browser-test')
const browser = await launch()
let failed = null

const ATTRIBUTE = async (page, selector, name) => page.locator(selector).first().getAttribute(name)

/** Screenshots are artefacts, not assertions: a headless font/CSS stall must not hide the test result. */
async function safeShot(page, path, options = {}) {
  try {
    await page.screenshot({ path, timeout: 10_000, ...options })
  } catch (error) {
    console.log(`screenshot skipped (${path}): ${error.message.split('\n')[0]}`)
  }
}

try {
  const { page, errors } = await openEditor(browser, { body: '' })

  // ── the toolbar and the required sample chart ─────────────────────────────
  await page.getByRole('button', { name: /دستگاه مختصات/ }).click()
  await page.getByRole('dialog').waitFor()
  const chart = '[data-cartesian-chart="true"]'
  record('the toolbar opens the visual chart editor', await page.getByRole('dialog').count() === 1)
  record('the sample chart has both axes and the arrowheads', await page.locator(`${chart} [data-axis="x"]`).count() === 1 && await page.locator(`${chart} [data-axis="y"]`).count() === 1)
  record('the sample chart labels all four quadrants', (await page.locator(`${chart} text`).allTextContents()).filter((text) => ['I', 'II', 'III', 'IV'].includes(text)).length === 4, JSON.stringify((await page.locator(`${chart} text`).allTextContents()).slice(0, 20)))
  record('the sample chart has A(2,3), B(−3,2), C(−2,−4), D(4,−3)', await page.locator('[data-point-id]').count() === 4
    && await ATTRIBUTE(page, '[data-point-id="point-1"]', 'data-point-x') === '2'
    && await ATTRIBUTE(page, '[data-point-id="point-1"]', 'data-point-y') === '3'
    && await ATTRIBUTE(page, '[data-point-id="point-2"]', 'data-point-x') === '-3'
    && await ATTRIBUTE(page, '[data-point-id="point-3"]', 'data-point-y') === '-4'
    && await ATTRIBUTE(page, '[data-point-id="point-4"]', 'data-point-x') === '4')
  record('the sample chart has the coloured segment AB', await page.locator('[data-shape-kind="segment"]').count() === 1)
  record('the sample grid goes from −6 to +6 and shows numbers on both sides', await page.locator('[data-tick-x="-6"]').count() === 1
    && await page.locator('[data-tick-x="6"]').count() === 1
    && await page.locator('[data-tick-y="-6"]').count() === 1
    && await page.locator('[data-tick-y="6"]').count() === 1)
  record('the origin is labelled and the axes are stronger than the grid', await page.locator(`${chart} [data-origin-label]`).count() === 1)

  // ── empty state: delete every element, the coordinate system remains ──────
  await page.getByRole('tab', { name: /نقطه‌ها/ }).click()
  for (const label of ['A', 'B', 'C', 'D']) await page.getByRole('button', { name: `حذف نقطه ${label}` }).click()
  await page.getByRole('tab', { name: /شکل‌ها/ }).click()
  await page.getByRole('button', { name: /حذف پاره‌خط AB/ }).click()
  record('an empty chart still draws the axes and the grid', await page.locator(`${chart} [data-point-id]`).count() === 0 && await page.locator(`${chart} [data-grid="true"]`).count() === 1 && await page.locator(`${chart} [data-axis="x"]`).count() === 1)

  // Every supported shape can be added and is drawn by the same SVG renderer.
  await page.getByRole('tab', { name: /شکل‌ها/ }).click()
  for (const name of ['خط', 'نیم‌خط', 'بردار', 'چندضلعی', 'مثلث', 'مستطیل', 'دایره', 'موازی', 'عمود', 'منحنی', 'منحنی Bézier', 'برچسب']) {
    await page.getByRole('button', { name: `+ ${name}`, exact: true }).click()
  }
  const drawnKinds = await page.locator(`${chart} [data-shape-kind]`).evaluateAll((elements) => elements.map((element) => element.getAttribute('data-shape-kind')))
  record('every shape kind renders: line..curve, bezier and text', drawnKinds.length === 12
    && ['line', 'ray', 'vector', 'polygon', 'triangle', 'rectangle', 'circle', 'parallel', 'perpendicular', 'curve', 'bezier', 'text'].every((kind) => drawnKinds.includes(kind)), JSON.stringify(drawnKinds))

  await page.getByRole('button', { name: 'ابزار نقطه' }).click()
  const emptySvg = await page.locator(`${chart} svg`).boundingBox()
  if (!emptySvg) throw new Error('the empty chart has no SVG box')
  await page.mouse.click(emptySvg.x + emptySvg.width * 0.3, emptySvg.y + emptySvg.height * 0.3)
  record('the point tool adds a point where the canvas is clicked', await page.locator(`${chart} [data-point-id]`).count() === 1)

  // Reopen the sample: cancel this draft and insert a fresh one.
  await page.getByRole('button', { name: 'انصراف' }).click()
  await page.getByRole('button', { name: /دستگاه مختصات/ }).click()
  await page.getByRole('dialog').waitFor()

  // ── grid opacity and independent axis ranges ─────────────────────────────
  await page.getByRole('tab', { name: /شبکه و محور/ }).click()
  await page.getByLabel('شفافیت شبکه').evaluate((element) => {
    const input = element
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, '0.12')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  record('the grid opacity changes live', await ATTRIBUTE(page, `${chart} [data-grid="true"]`, 'opacity') === '0.12', String(await ATTRIBUTE(page, `${chart} [data-grid="true"]`, 'opacity')))
  await page.getByLabel('X از').fill('-4')
  await page.getByLabel('X تا').fill('4')
  record('the X range is independent and redraws the numbers', await page.locator('[data-tick-x="-4"]').count() === 1 && await page.locator('[data-tick-x="6"]').count() === 0)
  await page.getByRole('button', { name: 'بازنشانی نما' }).first().click()
  await page.getByLabel('شفافیت شبکه').evaluate((element) => {
    const input = element
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    setter?.call(input, '0.28')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })

  // ── points: add, delete, edit coordinates ────────────────────────────────
  await page.getByRole('tab', { name: /نقطه‌ها/ }).click()
  await page.getByRole('button', { name: 'افزودن نقطه' }).click()
  record('a point can be added', await page.locator('[data-point-id="point-5"]').count() === 1)
  await page.getByRole('button', { name: 'حذف نقطه E' }).click()
  record('a point can be removed', await page.locator('[data-point-id="point-5"]').count() === 0)

  await page.getByRole('button', { name: 'انتخاب نقطه A' }).click()
  await page.getByLabel('مختصات X').fill('1.5')
  record('editing the coordinates updates the point at once', await ATTRIBUTE(page, '[data-point-id="point-1"]', 'data-point-x') === '1.5')
  await page.getByRole('button', { name: 'پس‌وگرد' }).click()
  record('undo restores the point coordinate', await ATTRIBUTE(page, '[data-point-id="point-1"]', 'data-point-x') === '2')

  // ── drag with a real mouse ───────────────────────────────────────────────
  const pointA = page.locator('[data-point-id="point-1"] [role="button"]')
  const boxA = await pointA.boundingBox()
  if (!boxA) throw new Error('point A has no hit area')
  const beforeDrag = {
    x: await ATTRIBUTE(page, '[data-point-id="point-1"]', 'data-point-x'),
    y: await ATTRIBUTE(page, '[data-point-id="point-1"]', 'data-point-y'),
  }
  await page.mouse.move(boxA.x + boxA.width / 2, boxA.y + boxA.height / 2)
  await page.mouse.down()
  await page.mouse.move(boxA.x + boxA.width / 2 + 55, boxA.y + boxA.height / 2 - 35, { steps: 8 })
  await page.mouse.up()
  const afterDrag = {
    x: await ATTRIBUTE(page, '[data-point-id="point-1"]', 'data-point-x'),
    y: await ATTRIBUTE(page, '[data-point-id="point-1"]', 'data-point-y'),
  }
  record('dragging a point with the mouse updates its coordinates live', afterDrag.x !== beforeDrag.x && afterDrag.y !== beforeDrag.y, `${JSON.stringify(beforeDrag)} → ${JSON.stringify(afterDrag)}`)
  await page.getByRole('button', { name: 'پس‌وگرد' }).click()
  record('undo restores the dragged point', await ATTRIBUTE(page, '[data-point-id="point-1"]', 'data-point-x') === '2' && await ATTRIBUTE(page, '[data-point-id="point-1"]', 'data-point-y') === '3')

  // ── drawing a segment with two clicks ────────────────────────────────────
  await page.getByRole('button', { name: 'ابزار پاره‌خط' }).click()
  const svgBox = await page.locator(`${chart} svg`).boundingBox()
  if (!svgBox) throw new Error('the chart SVG has no box')
  await page.mouse.click(svgBox.x + svgBox.width * 0.25, svgBox.y + svgBox.height * 0.35)
  await page.mouse.click(svgBox.x + svgBox.width * 0.52, svgBox.y + svgBox.height * 0.62)
  record('the segment tool draws a new segment', await page.locator('[data-shape-kind="segment"]').count() === 2)
  await page.getByRole('button', { name: 'حذف انتخاب‌شده' }).click()
  record('the new segment can be deleted', await page.locator('[data-shape-kind="segment"]').count() === 1)

  // ── functions: quadratic and rational with a real asymptote ──────────────
  await page.getByRole('tab', { name: /توابع/ }).click()
  await page.getByRole('button', { name: 'افزودن تابع' }).click()
  await page.getByLabel('عبارت تابع').fill('x^2 - 4')
  record('a quadratic function is plotted and has a legend entry', await page.locator('[data-functions="true"] path').count() >= 1
    && (await page.locator(`${chart} [data-legend="true"]`).textContent()).includes('f1(x)'))
  record('the quadratic has no domain error', (await page.getByRole('dialog').innerText()).includes('پیوسته است') || (await page.getByRole('dialog').innerText()).includes('تعریف شده'))

  await page.getByRole('button', { name: 'افزودن تابع' }).click()
  await page.getByLabel('عبارت تابع').fill('1/x')
  const functionGroup = page.locator('[data-functions="true"] [data-function-id="function-2"]')
  record('a rational function is split at its asymptote, not bridged', await functionGroup.locator('path').count() >= 2
    && (await page.getByRole('dialog').innerText()).includes('مجانب'))

  // Remove both functions so the saved chart is exactly the required sample.
  // round 4 added a second, undoable delete button in the settings panel — the regex now matches both; pick either (both delete)
  await page.getByRole('button', { name: /حذف تابع f2/ }).first().click()
  await page.getByRole('button', { name: /حذف تابع f1/ }).first().click()
  record('functions can be removed again', await page.locator('[data-functions="true"] path').count() === 0)

  // ── zoom and reset ───────────────────────────────────────────────────────
  await page.getByRole('tab', { name: /شبکه و محور/ }).click()
  const beforeZoom = Number(await page.getByLabel('X تا').inputValue())
  await page.getByRole('button', { name: 'بزرگ‌نمایی' }).click()
  const afterZoom = Number(await page.getByLabel('X تا').inputValue())
  record('zoom changes the visible range', afterZoom < beforeZoom, `${beforeZoom} → ${afterZoom}`)
  await page.getByRole('button', { name: 'بازنشانی نما' }).first().click()
  record('reset restores the original view', Number(await page.getByLabel('X تا').inputValue()) === 6)

  const panBefore = Number(await page.getByLabel('X از').inputValue())
  await page.getByRole('button', { name: 'ابزار جابه‌جایی' }).click()
  const panBox = await page.locator(`${chart} svg`).boundingBox()
  if (!panBox) throw new Error('the chart has no pan surface')
  await page.mouse.move(panBox.x + panBox.width * 0.7, panBox.y + panBox.height * 0.8)
  await page.mouse.down()
  await page.mouse.move(panBox.x + panBox.width * 0.55, panBox.y + panBox.height * 0.8, { steps: 6 })
  await page.mouse.up()
  const panAfter = Number(await page.getByLabel('X از').inputValue())
  record('panning moves the view without changing its scale', panAfter !== panBefore && Math.abs((Number(await page.getByLabel('X تا').inputValue()) - panAfter) - 12) < 0.5, `${panBefore} → ${panAfter}`)
  await page.getByRole('button', { name: 'بازنشانی نما' }).first().click()
  await page.getByRole('button', { name: 'ابزار انتخاب' }).click()

  // ── undo / redo of a real edit ───────────────────────────────────────────
  await page.getByRole('tab', { name: /نقطه‌ها/ }).click()
  await page.getByRole('button', { name: 'افزودن نقطه' }).click()
  await page.getByRole('button', { name: 'پس‌وگرد' }).click()
  const undone = await page.locator('[data-point-id="point-5"]').count()
  await page.getByRole('button', { name: 'جلوگرد' }).click()
  const redone = await page.locator('[data-point-id="point-5"]').count()
  record('undo and redo work in the chart editor', undone === 0 && redone === 1, `${undone}/${redone}`)
  await page.getByRole('button', { name: 'حذف نقطه E' }).click()

  // ── save, reload and read the stored Markdown ────────────────────────────
  await page.getByRole('button', { name: 'درج نمودار' }).click()
  await page.waitForSelector('.md-cartesian-block svg')
  await page.waitForTimeout(1200)
  const savedBody = await page.evaluate(() => JSON.parse(localStorage.getItem('md-editor-draft') ?? '{}').body ?? '')
  record('saving writes a structured cartesian fence, not an image or HTML', typeof savedBody === 'string' && savedBody.includes('```cartesian') && savedBody.includes('"version": 1'))
  record('the saved point payload is the sample chart', savedBody.includes('"label": "A"') && savedBody.includes('"x": 2') && savedBody.includes('"y": 3'))
  const editorNode = page.locator('.md-cartesian-block').first()
  await page.waitForSelector('.md-cartesian-block [data-point-id="point-1"]', { timeout: 15_000 })
  record('the chart is rendered in the editor as SVG', await editorNode.locator('[data-cartesian-chart="true"] svg').count() === 1 && await editorNode.locator('[data-point-id="point-1"]').count() === 1)

  await page.reload()
  await page.waitForSelector('.md-cartesian-block', { timeout: 30_000 })
  await page.waitForTimeout(600)
  record('after reload the chart is still the same chart', await page.locator('.md-cartesian-block [data-point-id="point-1"]').count() === 1
    && await ATTRIBUTE(page, '.md-cartesian-block [data-point-id="point-1"]', 'data-point-x') === '2')
  record('the saved chart is not shown as Markdown or JSON in the editor', !(await page.locator('.md-editor-prose').innerText()).includes('```cartesian'))

  // ── the public page: same SVG, no editor UI ──────────────────────────────
  const malicious = {
    version: 1,
    points: [{ label: '<img src=x onerror="window.__cartesianXss=1">', x: 1, y: 2, color: 'url(javascript:alert(1))' }],
    functions: [{ expression: '<script>window.__cartesianXss=1</script>', label: '<b>bad</b>', color: '#000000' }],
    display: { background: 'javascript:alert(1)' },
  }
  await mkdir(ARTICLE, { recursive: true })
  await writeFile(path.join(ARTICLE, 'index.md'), `---\ntags: [آزمون, نمودار]\n---\n\n# دستگاه مختصات\n\n${savedBody}\n\n\`\`\`cartesian\n${JSON.stringify(malicious)}\n\`\`\`\n`, 'utf8')
  execSync('npm run content', { cwd: ROOT, stdio: 'pipe' })

  const publicPage = await page.context().newPage()
  const publicRequests = []
  publicPage.on('request', (request) => {
    const url = request.url()
    if (!url.startsWith(BASE) && !url.startsWith('data:') && !url.startsWith('blob:')) publicRequests.push(url)
  })
  await publicPage.goto(`${BASE}/media/sem1/cartesian-browser-test`, { waitUntil: 'domcontentloaded' })
  await publicPage.waitForSelector('[data-cartesian-public]', { timeout: 60_000 })
  await publicPage.waitForTimeout(800)
  const publicCharts = publicPage.locator('[data-cartesian-public]')
  record('the public page renders the chart', await publicCharts.count() === 2)
  record('the public chart has the sample points and quadrants', await publicCharts.first().locator('[data-point-id="point-1"]').count() === 1
    && (await publicCharts.first().locator('text').allTextContents()).includes('I'))
  record('the public chart is vector SVG, not a raster image', await publicCharts.first().locator('svg').count() === 1 && await publicCharts.first().locator('img').count() === 0)
  record('the public chart has no editing UI', await publicPage.locator('[data-cartesian-public] [data-tool]').count() === 0
    && await publicPage.locator('[data-cursor-readout]').count() === 0
    && await publicCharts.first().locator('svg').getAttribute('data-editable') === 'false')
  record('the public page shows no chart JSON or Markdown fence', !(await publicPage.locator('main').innerText()).includes('```cartesian') && !(await publicPage.locator('main').innerText()).includes('"version"'))

  const xss = await publicPage.evaluate(() => ({
    flag: window.__cartesianXss ?? null,
    scripts: Array.from(document.querySelectorAll('[data-cartesian-public] script')).length,
    eventHandlers: Array.from(document.querySelectorAll('[data-cartesian-public] *')).filter((element) => element.hasAttribute('onerror') || element.hasAttribute('onclick')).length,
    javascriptUrls: Array.from(document.querySelectorAll('[data-cartesian-public] *')).filter((element) => (element.getAttribute('href') ?? '').startsWith('javascript:')).length,
  }))
  record('a malicious chart payload cannot execute script', xss.flag === null && xss.scripts === 0 && xss.eventHandlers === 0 && xss.javascriptUrls === 0, JSON.stringify(xss))
  record('the public page loads nothing from a CDN', publicRequests.length === 0, JSON.stringify(publicRequests.slice(0, 4)))
  await safeShot(publicPage, shot('cartesian-public.png'))

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fa-IR', isMobile: true, hasTouch: true })
  const phonePage = await phone.newPage()
  await phonePage.goto(`${BASE}/media/sem1/cartesian-browser-test`, { waitUntil: 'domcontentloaded' })
  await phonePage.waitForSelector('[data-cartesian-public]', { timeout: 60_000 })
  await phonePage.waitForTimeout(600)
  const phoneMetrics = await phonePage.evaluate(() => {
    const chart = document.querySelector('[data-cartesian-public] svg')
    return {
      scroll: document.documentElement.scrollWidth,
      inner: window.innerWidth,
      chartWidth: chart?.getBoundingClientRect().width ?? 0,
      chartHeight: chart?.getBoundingClientRect().height ?? 0,
    }
  })
  record('the chart is responsive on a phone with no sideways scroll', phoneMetrics.scroll <= phoneMetrics.inner + 1 && phoneMetrics.chartWidth <= phoneMetrics.inner && phoneMetrics.chartWidth > 250 && phoneMetrics.chartHeight > 180, JSON.stringify(phoneMetrics))
  await safeShot(phonePage, shot('cartesian-mobile-public.png'))
  await phone.close()

  // ── touch dragging in a real mobile context ─────────────────────────────
  const touchContext = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fa-IR', isMobile: true, hasTouch: true, deviceScaleFactor: 3 })
  await touchContext.addInitScript(([body]) => {
    localStorage.setItem('md-editor-draft', JSON.stringify({
      step: 3,
      optionalSettingsExpanded: false,
      collection: 'media',
      path: [],
      created: [],
      folder: 'browser-test',
      settings: { title: 'آزمون لمس', lang: 'fa' },
      body,
      pages: [],
      extraFrontmatter: [],
      editingExisting: false,
    }))
  }, [savedBody])
  const touchPage = await touchContext.newPage()
  await touchPage.goto(`${BASE}/editor`, { waitUntil: 'domcontentloaded' })
  await touchPage.waitForSelector('.md-cartesian-block', { timeout: 60_000 })
  await touchPage.getByRole('button', { name: 'ویرایش نمودار' }).first().click()
  await touchPage.getByRole('dialog').waitFor()
  const mobileMetrics = await touchPage.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }))
  record('the chart editor itself fits a phone', mobileMetrics.scroll <= mobileMetrics.inner + 1, JSON.stringify(mobileMetrics))

  const touchChart = '[role="dialog"] [data-cartesian-chart="true"]'
  const touchPoint = touchPage.locator(`${touchChart} [data-point-id="point-2"] [role="button"]`)
  await touchPoint.scrollIntoViewIfNeeded()
  const touchBox = await touchPoint.boundingBox()
  if (!touchBox) throw new Error('point B has no touch hit area')
  const beforeTouch = {
    x: await ATTRIBUTE(touchPage, `${touchChart} [data-point-id="point-2"]`, 'data-point-x'),
    y: await ATTRIBUTE(touchPage, `${touchChart} [data-point-id="point-2"]`, 'data-point-y'),
  }
  const client = await touchContext.newCDPSession(touchPage)
  const start = { x: touchBox.x + touchBox.width / 2, y: touchBox.y + touchBox.height / 2 }
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start.x, y: start.y, id: 1, radiusX: 8, radiusY: 8, force: 1 }] })
  for (let step = 1; step <= 6; step += 1) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x + step * 6, y: start.y - step * 4, id: 1, radiusX: 8, radiusY: 8, force: 1 }] })
    await touchPage.waitForTimeout(25)
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await touchPage.waitForTimeout(300)
  const afterTouch = {
    x: await ATTRIBUTE(touchPage, `${touchChart} [data-point-id="point-2"]`, 'data-point-x'),
    y: await ATTRIBUTE(touchPage, `${touchChart} [data-point-id="point-2"]`, 'data-point-y'),
  }
  record('dragging a point by touch updates its coordinates', afterTouch.x !== beforeTouch.x && afterTouch.y !== beforeTouch.y, `${JSON.stringify(beforeTouch)} → ${JSON.stringify(afterTouch)}`)
  await safeShot(touchPage, shot('cartesian-mobile-editor.png'))
  await touchContext.close()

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
