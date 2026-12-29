import { launch, openEditor, record, summary, BASE, shot } from './lib.mjs'

const browser = await launch()
const errors = []
process.on('unhandledRejection', (error) => errors.push(String(error)))

// ── 1) the public article page: buttons appear only here, per accordion
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'fa-IR' })
const page = await context.newPage()
page.on('pageerror', (error) => errors.push(error.message))
await page.goto(`${BASE}/media/sem1/basicMath/Intro`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('mjx-container', { timeout: 60_000 })
await page.waitForTimeout(1500)

const expectedTitles = [
  '۱. اعداد صحیح و اعداد طبیعی',
  '۲. اعداد مثبت و منفی',
  '۳. مقایسه و مرتب‌کردن اعداد',
  '۴. جمع و تفریق اعداد صحیح',
  '۵. ضرب و تقسیم اعداد صحیح',
  '۶. کسرها و عملیات روی کسرها',
  '۷. اعداد اعشاری',
  '۸. نسبت و تناسب',
  '۹. درصد و کاربردهای آن',
  '۱۰. توان و مفهوم آن',
  '۱۱. جذر و ریشهٔ دوم',
  '۱۲. عبارت‌های جبری',
  '۱۳. مقدار عددی عبارت‌های جبری',
  '۱۴. معادله و حل معادلات ساده',
  '۱۵. محیط و مساحت اشکال هندسی',
  '۱۶. زاویه‌ها و روابط بین آن‌ها',
  '۱۷. حجم و مساحت اجسام هندسی',
  '۱۸. اعداد گویا',
  '۱۹. نمایش اعداد گویا روی محور',
  '۲۰. عددهای گنگ و حقیقی',
]
const bodyText = await page.locator('main').innerText().catch(() => page.locator('body').innerText())
let lastIndex = -1
let orderOk = true
for (const title of expectedTitles) {
  const index = bodyText.indexOf(title)
  if (index === -1 || index <= lastIndex) orderOk = false
  lastIndex = Math.max(lastIndex, index)
}
record('the accordion titles appear in the fixed order', orderOk, expectedTitles.map((t) => bodyText.indexOf(t)).join(','))

const triggers = page.locator('.accordion-trigger')
record('twenty accordions render', (await triggers.count()) === 20, String(await triggers.count()))
for (let i = 0; i < 20; i += 1) {
  await triggers.nth(i).click()
  await page.waitForTimeout(120)
}
const continueButtons = page.getByRole('button', { name: 'ادامه آموزش با هوش مصنوعی' })
const summarizeButtons = page.getByRole('button', { name: 'خلاصه‌کردن مبحث با هوش مصنوعی' })
record('this article: twenty «ادامه آموزش با هوش مصنوعی» buttons', (await continueButtons.count()) === 20, String(await continueButtons.count()))
record('this article: twenty «خلاصه‌کردن مبحث با هوش مصنوعی» buttons', (await summarizeButtons.count()) === 20, String(await summarizeButtons.count()))

const firstTrigger = page.locator('.accordion-trigger').first()
await firstTrigger.click()
await page.waitForTimeout(400)
const panelText = await page.locator('.accordion-panel').first().innerText()
record('opening the first accordion reveals its teaching text', panelText.includes('اعداد طبیعی'), panelText.slice(0, 60))
record('each accordion lists its search keywords', panelText.includes('کلیدواژه'), panelText.slice(-120))

await continueButtons.first().click()
await page.waitForTimeout(600)
record('«ادامه آموزش» opens the assistant picker', (await page.getByText('کدوم هوش مصنوعی رو ترجیح میدی؟').count()) > 0)
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
await summarizeButtons.first().click()
await page.waitForTimeout(600)
record('«خلاصه‌کردن» opens the assistant picker', (await page.getByText('کدوم هوش مصنوعی رو ترجیح میدی؟').count()) > 0)
await page.keyboard.press('Escape')
const latexVisible = bodyText.includes('\\frac') || bodyText.includes('\\sqrt') || bodyText.includes('\\mathbb')
record('no LaTeX source is visible on the page', !latexVisible, 'mathIntro')
await page.screenshot({ path: shot('math-intro.png'), fullPage: false })
await context.close()

// ── 2) an accordion WITHOUT the ai attribute keeps the exact previous look (editor preview path, same components)
{
  const plain = await openEditor(browser, {
    body: '# آزمون تغییرناپذیری آکاردئون\n\n::::accordion\n:::item{title="پرسش بدون هوش مصنوعی"}\nاین یک آکاردئون عادی است و نباید دکمهٔ هوش مصنوعی نشان بدهد.\n:::\n::::\n',
  })
  await plain.page.waitForTimeout(1200)
  // Panels are aria-hidden while collapsed (out of the a11y tree), so count in the DOM, not via roles.
  const plainContinue = await plain.page.locator('button', { hasText: 'ادامه آموزش با هوش مصنوعی' }).count()
  const plainSummarize = await plain.page.locator('button', { hasText: 'خلاصه‌کردن مبحث با هوش مصنوعی' }).count()
  record('an accordion without «ai» shows no AI buttons (unchanged behavior)', plainContinue === 0 && plainSummarize === 0, `${plainContinue}/${plainSummarize}`)
  await plain.context.close()
}
{
  const opted = await openEditor(browser, {
    body: '# آزمون فعال‌سازی اختیاری\n\n::::accordion{ai}\n:::item{title="پرسش با هوش مصنوعی"}\nاین آکاردئون دکمه‌های هوش مصنوعی را فعال کرده است.\n:::\n::::\n',
  })
  await opted.page.waitForTimeout(1200)
  const aiContinue = await opted.page.locator('button', { hasText: 'ادامه آموزش با هوش مصنوعی' }).count()
  const aiSummarize = await opted.page.locator('button', { hasText: 'خلاصه‌کردن مبحث با هوش مصنوعی' }).count()
  record('an accordion with «ai» shows both AI buttons', aiContinue === 1 && aiSummarize === 1, `${aiContinue}/${aiSummarize}`)
  await opted.context.close()
}

// ── 3) the site's own search still finds the article via an accordion keyword
{
  const searchCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'fa-IR' })
  const searchPage = await searchCtx.newPage()
  searchPage.on('pageerror', (error) => errors.push(error.message))
  await searchPage.goto(`${BASE}/media/sem1?q=${encodeURIComponent('محتوا::قدر مطلق')}`, { waitUntil: 'domcontentloaded' })
  await searchPage.waitForTimeout(2000)
  const searchText = await searchPage.locator('main').innerText().catch(() => searchPage.locator('body').innerText())
  record('the site search finds the article via «محتوا::قدر مطلق»', searchText.includes('مقدمه‌ای بر ریاضیات'), searchText.slice(0, 160))
  await searchCtx.close()
}

// ── 4) an untouched legacy article renders its accordion-free page fine
{
  const legacyCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'fa-IR' })
  const legacyPage = await legacyCtx.newPage()
  legacyPage.on('pageerror', (error) => errors.push(error.message))
  await legacyPage.goto(`${BASE}/media/sem1/basicMath/ses1`, { waitUntil: 'domcontentloaded' })
  await legacyPage.waitForSelector('main', { timeout: 60_000 })
  const legacyButtons = await legacyPage.getByRole('button', { name: 'ادامه آموزش با هوش مصنوعی' }).count()
  const legacySummarize = await legacyPage.getByRole('button', { name: 'خلاصه‌کردن مبحث با هوش مصنوعی' }).count()
  record('the ses1 article shows no AI buttons (no accordions inside)', legacyButtons === 0 && legacySummarize === 0, `${legacyButtons}/${legacySummarize}`)
  await legacyCtx.close()
}

await browser.close()
console.log('page errors:', errors.slice(0, 5))
const ok = await summary()
process.exit(ok ? 0 : 1)
