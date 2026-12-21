import { launch, openEditor, record, shot, summary } from './lib.mjs'

const browser = await launch()
const { page, errors, requests } = await openEditor(browser, { body: 'سلام دنیا' })
console.log('title:', await page.title())
console.log('prose text:', (await page.locator('.md-editor-prose').first().innerText()).slice(0, 120))
console.log('editor count:', await page.locator('.md-editor-prose').count())
await page.screenshot({ path: shot('smoke-editor.png'), fullPage: false })
console.log('page errors:', errors.slice(0, 5))
console.log('cdn requests:', requests.filter((url) => /jsdelivr|cdnjs|unpkg|googleapis/.test(url)))
console.log('mathjax requests:', requests.filter((url) => /mathjax|mathlive|woff/.test(url)).slice(0, 8))
record('editor renders inside /editor', true)
await browser.close()
await summary()
