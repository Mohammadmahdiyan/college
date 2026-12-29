import { execSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { launch, openEditor, record, summary, BASE, shot } from './lib.mjs'

const ROOT = process.env.REPO_ROOT ?? process.cwd()
const ARTICLE = path.join(ROOT, 'content/sem1/audit-temp')
const BODY = `# کار و انرژی

در فیزیک، **کار** برابر است با نیرو ضربدر جابه‌جایی، و رابطهٔ آن $W = F d \\cos\\theta$ است.

::chat{a="پرسشگر" b="پاسخگو"}
a(یکای کار چیست؟)b(ژول؛ یعنی یک نیوتون در یک متر.)
::

::::accordion{faq}
:::item{title="کار چه زمانی صفر است؟" open}
وقتی نیرو بر جابه‌جایی عمود باشد.
:::
::::

$$
E = mc^{2}
$$
`

const browser = await launch()
let failed = null
try {
  const { page, errors } = await openEditor(browser, { body: BODY })
  await page.waitForTimeout(1200)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('md-editor-draft') ?? '{}').body)
  record('the editor saved the article', typeof saved === 'string' && saved.includes('::chat'), String(saved).slice(0, 120))
  record('the editor shows no syntax while saving', !(await page.locator('.md-editor-prose').first().innerText()).includes('::chat'))

  await mkdir(ARTICLE, { recursive: true })
  await writeFile(path.join(ARTICLE, 'index.md'), `---\ntags: [آزمون, ویرایشگر]\n---\n\n${saved}\n`, 'utf8')
  execSync('npm run content', { cwd: ROOT, stdio: 'pipe' })
  // The dev server watches content/ too; let its own refresh settle before opening the public route.
  await new Promise((resolve) => setTimeout(resolve, 1500))

  const page2 = await page.context().newPage()
  const external = []
  page2.on('request', (request) => {
    const url = request.url()
    if (!url.startsWith(BASE) && !url.startsWith('data:') && !url.startsWith('blob:')) external.push(url)
  })
  await page2.goto(`${BASE}/media/sem1/audit-temp`, { waitUntil: 'networkidle' })
  await page2.waitForSelector('mjx-container', { timeout: 60_000 })
  await page2.waitForTimeout(1200)
  const text = await page2.locator('main').innerText()
  record('the saved article opens on the public page', text.includes('کار و انرژی'), text.slice(0, 100))
  record('the public page renders the chat as a conversation', text.includes('یکای کار چیست؟') && text.includes('ژول'), text.slice(0, 200))
  record('the public page renders the accordion question', text.includes('کار چه زمانی صفر است؟'))
  record('the public page typesets the formulas', (await page2.locator('mjx-container').count()) >= 2, String(await page2.locator('mjx-container').count()))
  record('the public page shows no Markdown or LaTeX source', !/\\$|::chat|:::item|\\\\cos/.test(text), JSON.stringify(text.match(/\$|::chat|\\\\cos/g)))
  record('the public page loads nothing from a CDN', external.length === 0, JSON.stringify(external.slice(0, 4)))
  try {
    await page2.screenshot({ path: shot('saved-public.png'), fullPage: false, timeout: 10_000 })
  } catch (error) {
    console.log(`screenshot skipped: ${error.message.split('\n')[0]}`)
  }

  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fa-IR', isMobile: true, hasTouch: true })
  const phonePage = await phone.newPage()
  await phonePage.goto(`${BASE}/media/sem1/audit-temp`, { waitUntil: 'networkidle' })
  await phonePage.waitForSelector('mjx-container', { timeout: 60_000 })
  const overflow = await phonePage.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }))
  record('the saved article fits a phone', overflow.scroll <= overflow.inner + 1, JSON.stringify(overflow))
  console.log('editor errors:', errors.filter((line) => !line.includes("hasn't mounted")).slice(0, 3))
} catch (error) {
  failed = error
} finally {
  await rm(ARTICLE, { recursive: true, force: true })
  execSync('npm run content', { cwd: ROOT, stdio: 'pipe' })
  execSync('git checkout -- content/media.json', { cwd: ROOT, stdio: 'pipe' })
  await browser.close()
}
if (failed) throw failed
const ok = await summary()
process.exit(ok ? 0 : 1)
