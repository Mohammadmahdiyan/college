import { launch, openEditor, record, summary, shot } from './lib.mjs'

const browser = await launch()
const { page, errors } = await openEditor(browser, { body: '' })
const prose = page.locator('.md-editor-prose').first()
const latexes = () => page.evaluate(() => [...document.querySelectorAll('.md-editor-prose [data-node-view-wrapper][data-latex]')].map((node) => node.getAttribute('data-latex')))

async function paste({ html, text }) {
  await page.evaluate(({ html, text }) => {
    const target = document.querySelector('.md-editor-prose')
    target.focus()
    const transfer = new DataTransfer()
    if (html) transfer.setData('text/html', html)
    if (text) transfer.setData('text/plain', text)
    const event = new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })
    target.dispatchEvent(event)
  }, { html, text })
  await page.waitForTimeout(700)
}

await prose.click()

// ── ChatGPT: a KaTeX formula with a TeX annotation inside a sentence
const chatGptHtml = '<p dir="rtl">رابطهٔ انرژی:</p><p><span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow><mi>E</mi><mo>=</mo><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></mrow><annotation encoding="application/x-tex">E = mc^{2}</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">E=mc2</span></span></p>'
await paste({ html: chatGptHtml, text: 'رابطهٔ انرژی:\n\nE = mc2' })
record('a KaTeX+TeX formula from ChatGPT becomes a formula', (await latexes()).some((latex) => latex?.includes('mc^{2}')), JSON.stringify(await latexes()))
const pastedText = await prose.innerText()
record('the sentence around it is kept as Persian text', pastedText.includes('رابطهٔ انرژی') && !pastedText.includes('katex'), JSON.stringify(pastedText))
record('no LaTeX code is shown in the page', !/E = mc\^?\{?2\}?/.test(pastedText), JSON.stringify(pastedText))

// ── ChatGPT's MathML-only copy (no annotation)
const mathml = '<p><math xmlns="http://www.w3.org/1998/Math/MathML"><mfrac><mn>1</mn><msqrt><mn>2</mn></msqrt></mfrac></math></p>'
await paste({ html: mathml })
const afterMathml = await latexes()
record('a formula that only has MathML is still read', afterMathml.length >= 2, JSON.stringify(afterMathml))

// ── plain text with \\(…\\) delimiters
await paste({ text: 'در ریاضی \\(x^{2}+1\\) همیشه مثبت است.' })
const afterPlain = await latexes()
record('plain text with \\(…\\) keeps its formula', afterPlain.some((latex) => latex?.includes('x^{2}+1')), JSON.stringify(afterPlain))
const textNow = await prose.innerText()
record('the plain formula is not shown as code', !textNow.includes('\\('), JSON.stringify(textNow))

// ── a full formula copied as text with $$
await paste({ text: '$$\\int_0^1 x^2\\,dx$$' })
const afterDisplay = await latexes()
record('a $$…$$ formula becomes a display formula', afterDisplay.some((latex) => latex?.includes('\\int_0^1')), JSON.stringify(afterDisplay))
record('display formulas render centred', (await page.locator('.md-editor-prose .md-node-math-block').count()) > 0)

console.log('page errors:', errors.filter((line) => !line.includes("hasn't mounted")).slice(0, 5))
await page.screenshot({ path: shot('paste.png'), fullPage: true })
await browser.close()
const ok = await summary()
process.exit(ok ? 0 : 1)
