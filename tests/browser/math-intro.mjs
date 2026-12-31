import { launch, openEditor, record, summary, BASE, shot } from './lib.mjs'

const browser = await launch()
const errors = []
process.on('unhandledRejection', (error) => errors.push(String(error)))

// ── 1) the public course pages: the old single-article address redirects to the hub,
//        each topic is its own article carrying the article-level AI buttons (ai: true)
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'fa-IR' })
const page = await context.newPage()
page.on('pageerror', (error) => errors.push(error.message))
await page.goto(`${BASE}/media/sem1/basicMath/Intro`, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(1500)
record('the old Intro address redirects to the course hub', page.url().includes('/media/sem1/basicMath/intro'), page.url())

const hubText = await page.locator('main').innerText().catch(() => page.locator('body').innerText())
const expectedTitles = [
  '۶. مفهوم مجهول و متغیر',
  '۷. محور اعداد',
  '۸. مقایسه و مرتب‌سازی اعداد',
  '۹. اعداد طبیعی',
  '۱۰. اعداد صحیح',
  '۱۲. ضرب و تقسیم',
  '۱۳. ترتیب انجام عملیات',
  '۱۴. پرانتز و عبارت‌های عددی',
  '۱۵. بخش‌پذیری',
  '۱۶. مضرب و مقسوم‌علیه',
  '۱۷. اعداد اول و مرکب',
  '۱۸. ب.م.م و ک.م.م',
  '۱۹. مفهوم کسر',
  '۲۰. صورت و مخرج کسر',
  '۲۱. کسرهای مساوی',
  '۲۲. ساده‌کردن کسر',
  '۲۳. مقایسه کسرها',
  '۲۴. جمع و تفریق کسر',
  '۲۵. ضرب و تقسیم کسر',
  '۲۶. اعداد اعشاری',
  '۲۷. عملیات اعداد اعشاری',
  '۲۸. تبدیل کسر به اعشار و برعکس',
  '۲۹. نسبت',
]
let lastIndex = -1
let orderOk = true
for (const title of expectedTitles) {
  const index = hubText.indexOf(title)
  if (index === -1 || index <= lastIndex) orderOk = false
  lastIndex = Math.max(lastIndex, index)
}
record('the hub lists the 23 topics in course order', orderOk, expectedTitles.map((t) => hubText.indexOf(t)).join(','))
const hubTopicLinks = await page.locator('main a[href^="/media/sem1/basicMath/intro/"]').count()
record('the hub links to 23 topic articles', hubTopicLinks === 23, String(hubTopicLinks))
record('the hub carries no quiz inputs', (await page.locator('main input').count()) === 0)

// A topic article: own content + the two article-level AI buttons.
await page.goto(`${BASE}/media/sem1/basicMath/intro/ratio`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('mjx-container', { timeout: 60_000 })
await page.waitForTimeout(1500)
const topicText = await page.locator('main').innerText().catch(() => page.locator('body').innerText())
record('the ratio article shows its teaching text', topicText.includes('نسبت'), topicText.slice(0, 60))
record('the ratio article links back to the hub', topicText.includes('فهرست همهٔ مباحث'), topicText.slice(0, 60))

const continueButtons = page.getByRole('button', { name: 'ادامه آموزش با هوش مصنوعی' })
const summarizeButtons = page.getByRole('button', { name: 'خلاصه‌کردن مبحث با هوش مصنوعی' })
record('this article: one «ادامه آموزش با هوش مصنوعی» button', (await continueButtons.count()) === 1, String(await continueButtons.count()))
record('this article: one «خلاصه‌کردن مبحث با هوش مصنوعی» button', (await summarizeButtons.count()) === 1, String(await summarizeButtons.count()))

await continueButtons.first().click()
await page.waitForTimeout(600)
record('«ادامه آموزش» opens the assistant picker', (await page.getByText('کدوم هوش مصنوعی رو ترجیح میدی؟').count()) > 0)
await page.keyboard.press('Escape')
await page.waitForTimeout(300)
await summarizeButtons.first().click()
await page.waitForTimeout(600)
record('«خلاصه‌کردن» opens the assistant picker', (await page.getByText('کدوم هوش مصنوعی رو ترجیح میدی؟').count()) > 0)
await page.keyboard.press('Escape')
const latexVisible = topicText.includes('\\frac') || topicText.includes('\\sqrt') || topicText.includes('\\mathbb')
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
  record('the site search finds the topic article via «محتوا::قدر مطلق»', searchText.includes('اعداد صحیح'), searchText.slice(0, 160))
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
