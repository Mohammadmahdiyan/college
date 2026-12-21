import { launch, record, summary, BASE, shot } from './lib.mjs'

const browser = await launch()
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'fa-IR' })
const page = await context.newPage()
const requests = []
const errors = []
page.on('request', (request) => requests.push(request.url()))
page.on('pageerror', (error) => errors.push(error.message))

await page.goto(`${BASE}/media/sem1/basicMath/ses1`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('mjx-container', { timeout: 60_000 })
await page.waitForTimeout(1500)
const mathRendered = await page.locator('mjx-container').count()
record('the published page typesets its formulas', mathRendered > 3, String(mathRendered))
const bodyText = await page.locator('main').innerText().catch(() => page.locator('body').innerText())
record('no LaTeX source is visible on the page', !bodyText.includes('\\frac') && !bodyText.includes('\\sqrt'), bodyText.slice(0, 120))
const external = requests.filter((url) => !url.startsWith(BASE) && !url.startsWith('http://localhost') && !url.startsWith('data:') && !url.startsWith('blob:'))
record('the page loads nothing from outside its own origin', external.length === 0, JSON.stringify(external.slice(0, 5)))
const fonts = requests.filter((url) => url.includes('vendor/mathjax') || url.includes('MathJax_'))
record('MathJax comes from the site itself', fonts.length > 0, JSON.stringify([...new Set(fonts)].slice(0, 6)))
await page.screenshot({ path: shot('public-page.png'), fullPage: false })

// a phone-sized visit to the same page
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fa-IR', isMobile: true, hasTouch: true })
const phonePage = await phone.newPage()
await phonePage.goto(`${BASE}/media/sem1/basicMath/ses1`, { waitUntil: 'domcontentloaded' })
await phonePage.waitForSelector('mjx-container', { timeout: 60_000 })
const overflow = await phonePage.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }))
record('the published page fits a phone', overflow.scroll <= overflow.inner + 1, JSON.stringify(overflow))

console.log('page errors:', errors.slice(0, 3))
await browser.close()
const ok = await summary()
process.exit(ok ? 0 : 1)
