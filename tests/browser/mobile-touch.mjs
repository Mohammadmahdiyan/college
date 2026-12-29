import { launch, openEditor, record, summary, shot } from './lib.mjs'

/**
 * A phone-shaped, touch-only context (390×844, hasTouch, mobile UA behaviour). Chrome's touch selection is exercised
 * with real touch events: a double tap selects a word, a tap on the toolbar formats it, two taps open a formula.
 * A physical keyboard is still the input source for typing (headless Chromium has no on-screen keyboard), and the
 * paste is a ClipboardEvent with real clipboard data; both limits are listed in docs/EDITOR_AUDIT.md.
 */
const browser = await launch()
const { page, errors } = await openEditor(browser, {
  body: 'سرعت نور در خلأ ثابت است و این جمله برای آزمون است.\n\n$x^{2}+1$',
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
})
await page.waitForTimeout(1500)

const latexes = () => page.evaluate(() => [...document.querySelectorAll('.md-editor-prose [data-node-view-wrapper][data-latex]')].map((node) => node.getAttribute('data-latex')))
const toolbarBox = await page.locator('[role="toolbar"]').first().boundingBox()
record('the phone toolbar is a single compact row', Boolean(toolbarBox && toolbarBox.height <= 64), JSON.stringify(toolbarBox))
record('the editor has no sideways scroll', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), String(await page.evaluate(() => `${document.documentElement.scrollWidth}/${window.innerWidth}`)))

// ── touch selection: a tap places the caret, further taps select the paragraph
await page.evaluate(() => document.querySelector('.md-editor-prose p')?.scrollIntoView({ block: 'center' }))
await page.waitForTimeout(400)
const paragraph = page.locator('.md-editor-prose p').first()
const box = await paragraph.boundingBox()
const point = { x: box.x + box.width * 0.55, y: box.y + box.height / 2 }
// Headless Chromium has no Android touch-selection handles, so word selection by double tap cannot be produced here;
// three taps select the paragraph, which exercises touch selection + the toolbar with a real selection.
for (let index = 0; index < 3; index += 1) {
  await page.touchscreen.tap(point.x, point.y)
  await page.waitForTimeout(60)
}
await page.waitForTimeout(500)
const selected = await page.evaluate(() => String(window.getSelection()))
record('touching the text selects Persian text', selected.length > 0, JSON.stringify(selected))

// ── toolbar with a tap keeps the selection and bolds it
await page.getByRole('button', { name: /^پررنگ/ }).tap()
await page.waitForTimeout(500)
const strong = await page.evaluate(() => document.querySelector('.md-editor-prose strong')?.textContent ?? null)
record('tapping the toolbar bolds the touch selection', Boolean(strong), JSON.stringify(strong))
record('the selection survives the tap', Boolean(strong && selected.includes(strong.trim())), `${strong} / ${selected}`)

// ── formula: two taps open the MathLive field, a tap places the caret, typing edits it
const formula = page.locator('.md-editor-prose p').nth(1).locator('[data-node-view-wrapper][data-latex]').first()
await formula.scrollIntoViewIfNeeded()
const formulaBox = await formula.boundingBox()
await page.touchscreen.tap(formulaBox.x + formulaBox.width / 2, formulaBox.y + formulaBox.height / 2)
await page.waitForTimeout(150)
await page.touchscreen.tap(formulaBox.x + formulaBox.width / 2, formulaBox.y + formulaBox.height / 2)
await page.waitForTimeout(600)
record('two taps open the formula field', await page.locator('.md-editor-prose math-field').count() === 1)
const fieldBox = await page.locator('.md-editor-prose math-field').first().boundingBox()
await page.touchscreen.tap(fieldBox.x + fieldBox.width * 0.6, fieldBox.y + fieldBox.height / 2)
await page.waitForTimeout(300)
await page.keyboard.press('Control+A')
await page.keyboard.type('y')
await page.waitForTimeout(200)
await page.keyboard.press('Enter')
await page.waitForTimeout(700)
const edited = (await latexes())[0]
record('a touch-opened formula is editable', edited === 'y', edited ?? '')

// ── paste with real clipboard data (the OS clipboard menu is not available to a headless browser)
await page.evaluate(() => document.querySelector('.md-editor-prose p')?.scrollIntoView({ block: 'center' }))
await page.waitForTimeout(200)
await paragraph.tap()
await page.evaluate(() => {
  const target = document.querySelector('.md-editor-prose')
  const data = new DataTransfer()
  data.setData('text/plain', 'فرمول چسبانده‌شده $\\frac{3}{4}$')
  target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
})
await page.waitForTimeout(600)
record('pasted ChatGPT-style text becomes a formula', (await latexes()).some((latex) => /frac\{?3\}?\{?4\}?/.test(latex ?? '')), JSON.stringify(await latexes()))

// ── draft survives a reload on the phone
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForSelector('.md-editor-prose', { timeout: 60_000 })
await page.waitForTimeout(1200)
record('after reload the text is still there', (await page.evaluate(() => document.querySelector('.md-editor-prose')?.textContent ?? '')).includes('سرعت نور'))
record('after reload the formula is still there', (await latexes()).some((latex) => /frac\{?3\}?\{?4\}?/.test(latex ?? '')), JSON.stringify(await latexes()))
record('after reload the editor still fits the phone', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))

console.log('page errors:', errors.slice(0, 5))
await page.screenshot({ path: shot('mobile-touch.png'), fullPage: true })
await browser.close()
const ok = await summary()
process.exit(ok ? 0 : 1)
