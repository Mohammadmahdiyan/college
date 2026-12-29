import { launch, openEditor, record, summary, shot } from './lib.mjs'

const browser = await launch()
const { page, errors, requests } = await openEditor(browser, { body: '' })
const prose = page.locator('.md-editor-prose').first()

const domSelection = () => page.evaluate(() => window.getSelection()?.toString() ?? '')

// ── 1. Persian prose, word selection, bold from the toolbar, selection kept
await prose.click()
await page.keyboard.insertText('سرعت نور در خلأ ثابت است')
await page.keyboard.press('Shift+Control+ArrowRight')
const selectedBefore = await domSelection()
record('selecting a Persian word selects text', selectedBefore.trim().length > 0, JSON.stringify(selectedBefore))

await page.getByRole('button', { name: /^پررنگ/ }).click()
await page.waitForTimeout(120)
const boldHTML = await prose.innerHTML()
record('bold wraps the selected Persian words in <strong>', /<strong>[^<]*<\/strong>/.test(boldHTML), boldHTML.slice(0, 120))
const selectedAfter = await domSelection()
record('selection survives clicking the toolbar', selectedAfter === selectedBefore, JSON.stringify(selectedAfter))

// ── 2. power and index over a selection
await page.keyboard.press('End')
await page.keyboard.insertText(' جرم ')
await page.keyboard.press('Shift+Control+ArrowRight')
const mass = await domSelection()
await page.getByRole('button', { name: /^توان/ }).click()
await page.waitForSelector('math-field')
await page.waitForTimeout(350)
const afterPower = await page.evaluate(() => [...document.querySelectorAll('.md-editor-prose [data-node-view-wrapper][data-latex]')].map((node) => node.getAttribute('data-latex')))
record('power keeps the selected text as its base', afterPower.some((latex) => latex?.includes(mass.trim())), `${JSON.stringify(mass)} → ${JSON.stringify(afterPower)}`)

await page.keyboard.type('2')
await page.keyboard.press('Enter')
await page.waitForTimeout(400)
const afterExponent = await page.evaluate(() => [...document.querySelectorAll('.md-editor-prose [data-node-view-wrapper][data-latex]')].map((node) => node.getAttribute('data-latex')))
record('typing into the power template writes the exponent', afterExponent.some((latex) => /\^\{?2\}?/.test(latex ?? '')), JSON.stringify(afterExponent))

// ── 3. the index button, on its own
await page.locator('.md-editor-prose').first().click({ position: { x: 5, y: 5 } })
await page.keyboard.press('Control+End')
await page.keyboard.insertText(' اندیس‌دار ')
await page.keyboard.press('Shift+Control+ArrowRight')
await page.getByRole('button', { name: /^اندیس/ }).click()
await page.waitForSelector('math-field')
await page.waitForTimeout(350)
await page.keyboard.type('i')
await page.keyboard.press('Enter')
await page.waitForTimeout(400)
const latexAll = await page.evaluate(() => [...document.querySelectorAll('.md-editor-prose [data-node-view-wrapper][data-latex]')].map((node) => node.getAttribute('data-latex')))
record('exponent is rendered as mathematics', await page.locator('.md-editor-prose mjx-container').count() > 0)
record('index template writes a subscript', latexAll.some((latex) => /_\{?i\}?/.test(latex ?? '')), JSON.stringify(latexAll))

console.log('page errors:', errors.filter((line) => !line.includes("hasn't mounted")).slice(0, 5))
console.log('cdn requests:', requests.filter((url) => /jsdelivr|cdnjs|unpkg|googleapis/.test(url)))
await page.screenshot({ path: shot('editing.png'), fullPage: true })
await browser.close()
const ok = await summary()
process.exit(ok ? 0 : 1)
